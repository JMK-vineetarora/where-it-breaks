// Checks that run the same way in the browser and on the command line.

import { F } from './fraction.js';
import { readStory, run, evaluate } from './language.js';
import { layOut, examine, isInside, wholeMap } from './search.js';
import { isPairClaim } from './claims.js';
import { SHELF, makeRule, frameFrom } from './stories.js';
import { readSentence } from './reader.js';

const WITHIN = { exact: '0', '4 decimals': '0.00005', 'half a point': '0.5%', '1 point': '1%' };

export function checkClassic(problem) {
  const answer = run(readStory(problem.program)).answer;
  const off = answer.minus(F(problem.published)).abs();
  return { answer, off, passes: !off.gt(F(WITHIN[problem.within])) };
}

// ---------------------------------------------------------------- is the nearest break the nearest?
//
// Audited the slow way. Every case is judged again with ordinary arithmetic,
// distances are walked one step at a time across the map, and the search has to
// give the same answer. Nothing here calls the search's own ranking.

export const AUDITED = [...SHELF,
  'A positive result on a good test means you probably have the disease.',
  'If the disease is rarer than the test’s mistakes, a positive is probably wrong.',
  'If a test comes back positive you almost certainly have it',
  'A negative on a 90% test means a 90% chance of being healthy',
  'The rarer the disease, the less a positive means.',
  'How common the disease is doesn’t matter, only the test does.',
  'I’ve missed nine times, so the next one is more likely to win.',
  'With 23 people, a shared birthday is unlikely.',
  'If I flip a coin 10 times, I’ll get 5 heads.',
  'If 1 in 4 people have it, one of any four people has it.',
];
const TINY = 1e-12;

function brokenByHand(rule, c) {
  const world = c.world.toNumber(), says = Math.min(1, Math.max(0, evaluate(rule.claim.expr, {}, c.values).toNumber()));
  return {
    equals: Math.abs(world - says) > 0.05 + TINY, 'at least': says - world > 0.05 + TINY, 'at most': world - says > 0.05 + TINY,
    'more than': world <= says + TINY, 'less than': world >= says - TINY,
  }[rule.claim.kind];
}
function pairBrokenByHand(rule, a, b) {
  const up = b.world.toNumber() - a.world.toNumber(), level = a.world.equals(b.world);
  return { same: Math.abs(up) > 0.05 + TINY, rises: level || up < 0, falls: level || up > 0 }[rule.claim.kind];
}
function walkFrom(grid, claimed) {
  const steps = new Map(claimed.map((c) => [`${c.i},${c.j}`, 0]));
  let edge = [...steps.keys()];
  for (let d = 1; edge.length; d++) {
    const next = [];
    for (const key of edge) {
      const [i, j] = key.split(',').map(Number);
      for (const [x, y] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) {
        if (x < 0 || y < 0 || x >= grid.columns || y >= grid.rows || steps.has(`${x},${y}`)) continue;
        steps.set(`${x},${y}`, d);
        next.push(`${x},${y}`);
      }
    }
    edge = next;
  }
  return (c) => steps.get(`${c.i},${c.j}`);
}

// Tries `each` random claims about one rule. Returns how many it checked and a
// description of any it got wrong.
export function auditNearest(text, each, random = Math.random) {
  const rule = makeRule(text, readSentence(text).found);
  const grid = layOut(rule);
  const between = (n) => { const a = Math.floor(random() * n), b = Math.floor(random() * n); return [Math.min(a, b), Math.max(a, b)]; };
  const frames = [wholeMap(grid), frameFrom(rule, grid), ...Array.from({ length: each }, () => ({ i: between(grid.columns), j: between(grid.rows) }))];
  const misses = [];
  let checked = 0;
  for (const frame of frames) {
    const result = examine(rule, frame, grid);
    const claimed = grid.cells.filter((c) => isInside(frame, c) && (!rule.when || evaluate(rule.when, {}, c.values)));
    if (!claimed.length) continue;
    checked++;
    const far = walkFrom(grid, claimed);
    let breaks;
    if (rule.claim.expr) breaks = grid.cells.filter((c) => brokenByHand(rule, c)).map(far);
    else {
      const along = grid.x?.name === rule.claim.param ? 'i' : 'j', across = along === 'i' ? 'j' : 'i';
      breaks = grid.cells.flatMap((a) => grid.cells.filter((b) => b[across] === a[across] && b[along] > a[along] && pairBrokenByHand(rule, a, b)).map((b) => far(a) + far(b)));
    }
    const inside = breaks.includes(0), least = breaks.length ? Math.min(...breaks) : null;
    if (Boolean(result.inside) !== inside) misses.push(`${text}: ${inside ? 'missed a break inside' : 'found a break that isn’t there'}`);
    else if (!inside && (result.outside?.outside ?? null) !== least) misses.push(`${text}: offered a break ${result.outside?.outside} steps away, the nearest is ${least}`);
  }
  return { checked, misses };
}
