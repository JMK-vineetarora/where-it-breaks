// The search. It never asks a model for a counterexample: it goes through
// every case on a ladder of familiar numbers, runs the story exactly in each
// one, and ranks the breaks. If the rule holds everywhere the learner claims
// it, the search steps outside the claim and reports the nearest break there.

import { F, ZERO } from './fraction.js';
import { run, rebuild, evaluate, printExpr, StoryError } from './language.js';
import { judge, judgePair, isPairClaim, TOLERANCE } from './claims.js';

// ---------------------------------------------------------------- ladders

// `familiar` lists the same numbers from most to least familiar. It decides
// which break is simplest to look at, never whether something is a break.
export const LADDERS = {
  share: {
    steps: ['1/1000', '1/200', '1/100', '1/50', '1/20', '1/10', '1/5', '1/2', '9/10'],
    familiar: ['1/10', '1/2', '1/100', '1/5', '1/20', '1/50', '9/10', '1/1000', '1/200'],
  },
  rate: {
    steps: ['60%', '70%', '80%', '90%', '95%', '99%', '99.9%'],
    familiar: ['90%', '99%', '80%', '95%', '70%', '60%', '99.9%'],
  },
  slip: {
    steps: ['0.1%', '1%', '2%', '5%', '10%', '20%', '30%'],
    familiar: ['10%', '1%', '5%', '20%', '2%', '30%', '0.1%'],
  },
  chance: {
    steps: ['1/1000', '1/100', '1/50', '1/20', '1/10', '1/6', '1/4', '1/2'],
    familiar: ['1/10', '1/2', '1/100', '1/6', '1/20', '1/4', '1/50', '1/1000'],
  },
  number: {
    steps: [1, 2, 3, 5, 10, 20, 50, 100],
    familiar: [10, 100, 5, 20, 2, 50, 3, 1],
  },
};

export function ladder(param) {
  const base = param.steps ? { steps: param.steps, familiar: param.familiar ?? param.steps } : LADDERS[param.type];
  if (!base) throw new StoryError(`No ladder for ${param.type}`);
  const steps = base.steps.map(F);
  const typed = param.typed == null ? null : F(param.typed);
  if (typed && !steps.some((s) => s.equals(typed))) {
    const at = steps.findIndex((s) => s.gt(typed));
    steps.splice(at < 0 ? steps.length : at, 0, typed);
  }
  const order = base.familiar.map(F);
  const rank = steps.map((s) => {
    if (typed && s.equals(typed)) return 0;
    const at = order.findIndex((o) => o.equals(s));
    return at < 0 ? order.length + 1 : at + 1;
  });
  return { steps, rank, typed: typed ? steps.findIndex((s) => s.equals(typed)) : -1 };
}

// The two numbers the map moves. Numbers the learner left out come first:
// they are what the rule silently claims does not matter.
export function axesOf(rule) {
  const free = rule.story.params;
  const order = [...free].sort((a, b) => (rule.params[a].typed != null) - (rule.params[b].typed != null));
  const must = isPairClaim(rule.claim) ? [rule.claim.param] : [];
  const chosen = [...new Set([...must, ...order])].slice(0, 2);
  // Common/rare reads best left to right, accuracy top to bottom.
  return chosen.sort((a, b) => (rule.params[a].axis ?? 'x').localeCompare(rule.params[b].axis ?? 'x') || free.indexOf(a) - free.indexOf(b));
}

// ---------------------------------------------------------------- the grid

export function layOut(rule) {
  const axes = axesOf(rule).map((name) => ({ name, ...ladder(rule.params[name]) }));
  const fixed = {};
  for (const name of rule.story.params) {
    if (axes.some((a) => a.name === name)) continue;
    const l = ladder(rule.params[name]);
    fixed[name] = l.steps[l.typed >= 0 ? l.typed : l.rank.indexOf(Math.min(...l.rank))];
  }
  const [x = null, y = null] = axes;
  const cells = [];
  for (let j = 0; j < (y ? y.steps.length : 1); j++) {
    for (let i = 0; i < (x ? x.steps.length : 1); i++) {
      const values = { ...fixed };
      if (x) values[x.name] = x.steps[i];
      if (y) values[y.name] = y.steps[j];
      cells.push({ i, j, values, rank: (x?.rank[i] ?? 0) + (y?.rank[j] ?? 0), moved: movedFrom(rule, values) });
    }
  }
  return { x, y, cells, columns: x ? x.steps.length : 1, rows: y ? y.steps.length : 1 };
}
const movedFrom = (rule, values) => Object.keys(values)
  .filter((n) => rule.params[n].typed != null && !F(rule.params[n].typed).equals(values[n])).length;

// Runs a new story once, at its most familiar numbers, before anyone is shown
// it. One that is too big, or leaves nobody after its keep step, stops here.
export function tryOnce(rule) {
  const { cells } = layOut(rule);
  const [first] = [...cells].sort((a, b) => a.moved - b.moved || a.rank - b.rank);
  const { answer } = run(rule.story, first.values);
  if (!answer) throw new StoryError('Nothing is left after the keep step, so there is no answer.');
  return rule;
}

export const wholeMap = (grid) => ({ i: [0, grid.columns - 1], j: [0, grid.rows - 1] });
export const isInside = (frame, c) => c.i >= frame.i[0] && c.i <= frame.i[1] && c.j >= frame.j[0] && c.j <= frame.j[1];

// ---------------------------------------------------------------- examining

// Runs the story for one case, the first time anyone needs it. Null means the
// story has no answer there: nothing is left after the keep step.
export function solve(rule, c) {
  if (c.world !== undefined) return;
  try { c.world = run(rule.story, c.values).answer; } catch (e) { if (!(e instanceof StoryError)) throw e; c.world = null; }
}

// Goes through every case once. `frame` is the part of the map the learner
// still claims, and `rule.when` can narrow it further ("if the disease is
// rarer than the test's mistakes"). They change what counts as claimed, never
// what is true. How far outside a case lies is counted in steps along the
// ladders to the nearest claimed case.
export function examine(rule, frame = null, grid = layOut(rule)) {
  frame ??= wholeMap(grid);
  const { claim } = rule;
  for (const c of grid.cells) {
    solve(rule, c);
    c.inside = isInside(frame, c) && (!rule.when || evaluate(rule.when, {}, c.values));
    c.verdict = null;
  }
  const mine = grid.cells.filter((c) => c.inside);
  for (const c of grid.cells) {
    c.outside = mine.reduce((least, m) => Math.min(least, Math.abs(m.i - c.i) + Math.abs(m.j - c.j)), Infinity);
  }
  const breaks = isPairClaim(claim) ? pairBreaks(rule, grid) : caseBreaks(rule, grid);
  breaks.sort((a, b) => a.outside - b.outside || a.moved - b.moved || a.faint - b.faint || a.rank - b.rank || b.gap.compare(a.gap) || a.order - b.order);
  const usable = grid.cells.filter((c) => c.world);
  const claimed = usable.filter((c) => c.inside);
  const inside = breaks.find((b) => b.outside === 0) ?? null;
  return {
    grid, frame, breaks, inside,
    outside: inside ? null : breaks.find((b) => b.outside > 0 && b.outside < Infinity) ?? null,
    claimed: claimed.length,
    holding: claimed.filter((c) => c.verdict.holds).length,
    everywhere: usable.length,
    holdingEverywhere: usable.filter((c) => c.verdict.holds).length,
    exact: claimed.length > 0 && claimed.every((c) => c.verdict.exact),
  };
}

function caseBreaks(rule, grid) {
  const breaks = [];
  grid.cells.forEach((c, order) => {
    if (!c.world) return;
    c.verdict = judge(rule.claim, c.world, c.values);
    if (!c.verdict.holds) {
      breaks.push({ cells: [c], gap: c.verdict.gap, outside: c.outside, moved: c.moved, faint: +!c.verdict.gap.gt(TOLERANCE), rank: c.rank, order });
    }
  });
  return breaks;
}

// Claims such as "the same for every size" are about pairs of cases that
// differ in one number. Each pair on the map is compared exactly.
function pairBreaks(rule, grid) {
  const { claim } = rule;
  const along = grid.x?.name === claim.param ? 'i' : 'j';
  const across = along === 'i' ? 'j' : 'i';
  const breaks = [];
  const lines = new Map();
  for (const c of grid.cells) if (c.world) lines.set(c[across], [...(lines.get(c[across]) ?? []), c]);
  for (const line of lines.values()) {
    line.sort((a, b) => a[along] - b[along]);
    const seen = line.filter((c) => c.inside);
    const here = seen.length ? seen : line;
    const flat = here.every((c) => c.world.equals(here[0].world));
    const anchor = here.reduce((a, b) => (b.rank < a.rank ? b : a));
    line.forEach((c, k) => {
      // A direction is judged against the case before; the first one, against the case after.
      const [low, high] = k ? [line[k - 1], c] : [c, line[1]];
      const v = claim.kind === 'changes' ? { holds: !flat || here.length < 2, gap: ZERO }
        : claim.kind === 'same' ? judgePair(claim, anchor.world, c.world)
          : high ? judgePair(claim, low.world, high.world) : { holds: true, gap: ZERO };
      c.verdict = { ...v, says: null, exact: false, anchor: claim.kind === 'same' && c === anchor };
    });
    if (claim.kind === 'changes') {
      if (flat && here.length > 1) breaks.push(pair(here[0], here.at(-1), ZERO));
      continue;
    }
    line.forEach((a, m) => line.slice(m + 1).forEach((b) => {
      const v = judgePair(claim, a.world, b.world);
      if (!v.holds) breaks.push(pair(a, b, v.gap));
    }));
  }
  function pair(a, b, gap) {
    return { cells: [a, b], gap, outside: a.outside + b.outside, moved: Math.max(a.moved, b.moved), faint: 0, rank: a.rank + b.rank, order: breaks.length };
  }
  return breaks;
}

// ---------------------------------------------------------------- one change to the story

// Three fixed operators. Each makes a neighbouring story by changing one step:
// forget something a pick avoids, always take the lowest choice, or ask for
// the same evidence twice. Dropping what Monty's host avoids is how the search
// arrives at the host who doesn't know, without anyone naming that puzzle.
export function editsOf(story) {
  const out = [];
  const swap = (k, step) => rebuild(story.steps.map((s, i) => (i === k ? step : s)), story.ask);
  story.steps.forEach((s, k) => {
    if (s.kind === 'pick' && s.avoid?.length) {
      for (const n of s.avoid) out.push({ id: `drop:${s.name}:${n}`, step: s.name, about: n, kind: 'drop', story: swap(k, { ...s, avoid: s.avoid.filter((x) => x !== n) }) });
      if (!s.lowest) out.push({ id: `lowest:${s.name}`, step: s.name, kind: 'lowest', story: swap(k, { ...s, lowest: true }) });
    }
    if (s.kind === 'pick' && s.chance?.op === 'if') {
      const keepAt = story.steps.findIndex((t) => t.kind === 'keep' && [s.name, `not ${s.name}`].includes(printExpr(t.cond)));
      if (keepAt < 0) return;
      const again = `${s.name}_again`;
      const keep = story.steps[keepAt];
      const twice = { kind: 'keep', cond: keep.cond.op === 'not' ? { op: 'not', a: { op: 'name', name: again } } : { op: 'name', name: again } };
      const steps = [...story.steps.slice(0, k + 1), { ...s, name: again }, ...story.steps.slice(k + 1, keepAt + 1), twice, ...story.steps.slice(keepAt + 1)];
      out.push({ id: `again:${s.name}`, step: s.name, kind: 'again', story: rebuild(steps, story.ask) });
    }
  });
  return out;
}

// What the rule says and what happens in each neighbouring story, at one case.
export function tryEdits(rule, values) {
  if (isPairClaim(rule.claim)) return [];
  return editsOf(rule.story).flatMap((edit) => {
    try {
      const world = run(edit.story, values).answer;
      return world ? [{ ...edit, values, world, verdict: judge(rule.claim, world, values) }] : [];
    } catch (e) { if (e instanceof StoryError) return []; throw e; }
  });
}
