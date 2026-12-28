// Prints a story in English from the program itself. The words a learner ticks
// are generated from the same steps the engine runs, so the two can't drift
// apart. A story only brings its vocabulary: what "sick" means when it is yes,
// what one try is called, and so on.

import { printExpr, printStep, evaluate, names } from './language.js';
import { F } from './fraction.js';
import { percent, share } from './crowd.js';
import { isPairClaim, saysAt } from './claims.js';

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const list = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);

// `known` holds the numbers that are settled: typed by the learner, or fixed
// by the case being looked at. Anything else is printed as not said.
export function storyInWords(rule, known) {
  const w = writer(rule, known);
  return [...rule.story.steps.map((s) => ({ code: printStep(s), keep: s.kind === 'keep', ...w.step(s) })),
    { code: `ask ${printExpr(rule.story.ask)}`, keep: false, text: w.ask(rule.story.ask), open: [] }];
}

export function writer(rule, known = {}) {
  const { words = {}, says = {}, run } = rule;
  const who = run.rel ?? 'who';
  const values = Object.fromEntries(Object.entries(known).map(([k, v]) => [k, F(v)]));
  const word = (n) => words[n] ?? {};
  const noun = (n) => word(n).noun ?? n.replaceAll('_', ' ');
  const yes = (n) => word(n).yes ?? noun(n);
  const no = (n) => word(n).no ?? `not ${yes(n)}`;
  const isFlag = (e) => e.op === 'name' && word(e.name).yes !== undefined;

  // The value of a formula if everything in it is known, else null.
  const value = (e) => (names(e).size && ![...names(e)].every((n) => n in values) ? null : evaluate(e, {}, values));
  const missing = (e) => [...names(e)].filter((n) => !(n in values) && rule.story.params.includes(n));
  const amount = (e, style = share) => { const v = value(e); return v === null ? null : style(v); };

  function condition(e) {
    const own = says[printExpr(e)];
    if (own) return own;
    if (e.op === 'name') return run.who ? `they ${yes(e.name)}` : yes(e.name);
    if (e.op === 'not' && e.a.op === 'name') return run.who ? `they ${no(e.a.name)}` : no(e.a.name);
    if (e.op === 'not') return `it is not true that ${condition(e.a)}`;
    if (e.op === 'and' || e.op === 'or') return `${condition(e.a)} ${e.op} ${condition(e.b)}`;
    const is = { '==': 'is', '!=': 'isn’t', '<': 'is less than', '>': 'is more than', '<=': 'is at most', '>=': 'is at least' }[e.op];
    return is ? `${thing(e.a)} ${is} ${thing(e.b)}` : printExpr(e);
  }
  function thing(e) {
    if (e.op === 'name') return words[e.name] ? noun(e.name) : e.name in values ? share(values[e.name]) : e.name.replaceAll('_', ' ');
    if (e.op === 'number') return e.value.isWhole ? String(e.value) : share(e.value);
    return printExpr(e);
  }

  function chances(e, name, open) {
    if (e.op !== 'if') {
      const v = amount(e, percent);
      if (v === null) open.push(...missing(e));
      return run.who ? [`${v ?? 'some'} ${yes(name)}`] : [`${yes(name)} ${v === null ? 'some of the time' : `with chance ${v}`}`];
    }
    const flag = e.test.op === 'name' ? e.test.name : null;
    const when = flag && run.who ? `of those ${who} ${yes(flag)}` : `when ${condition(e.test)}`;
    const other = flag && run.who ? `of those ${who} ${no(flag)}` : 'otherwise';
    const rest = e.no.op === 'if' ? chances(e.no, name, open) : chances(e.no, name, open).map((s) => `${other}, ${s}`);
    return [...chances(e.yes, name, open).map((s) => `${when}, ${s}`), ...rest];
  }

  // "9 in 10", or "90% when they have the disease and 10% otherwise".
  const chance = (e, open, style = share) => {
    if (e.op === 'if') return `${chance(e.yes, open, percent)} when ${condition(e.test)} and ${chance(e.no, open, percent)} otherwise`;
    const v = amount(e, style);
    if (v === null) open.push(...missing(e));
    return v ?? 'you didn’t say';
  };

  function step(s) {
    const open = [];
    if (s.kind === 'keep') {
      const flag = isFlag(s.cond) ? yes(s.cond.name) : s.cond.op === 'not' && isFlag(s.cond.a) ? no(s.cond.a.name) : null;
      if (run.who && flag) return { text: `Keep only the ${run.many} ${who} ${flag}.`, open };
      const what = condition(s.cond);
      return { text: `Keep only the ${run.many} ${/^(?:who|that) /.test(what) ? what : `where ${what}`}.`, open };
    }
    if (s.kind === 'count') {
      const w = word(s.name);
      if (s.picks) {
        const n = amount(s.picks, String), m = amount(s.from, String);
        if (n === null) open.push(...missing(s.picks));
        return { text: `Count the different ${noun(s.name)} among ${n ?? 'some'} ${w.units ?? 'picks'}, with ${m} equally likely.`, open };
      }
      const n = amount(s.tries, String);
      if (n === null) open.push(...missing(s.tries));
      const odds = chance(s.chance, open).replace(/^you didn’t say$/, 'some of the time').replace(/^(?!some of)/, 'with chance ');
      return { text: w.line?.(n ?? 'some', odds) ?? `Count the ${noun(s.name)} in ${n ?? 'some'} ${w.units ?? 'tries'}. Each ${w.unit ?? 'try'} is ${w.single ?? 'a yes'} ${odds}.`, open };
    }
    if (s.chance) {
      if (s.chance.op === 'if') return { text: chances(s.chance, s.name, open).map((t) => `${cap(t)}.`).join(' '), open };
      const v = value(s.chance);
      if (v === null) open.push(...missing(s.chance));
      if (run.who) return { text: v === null ? `Some ${run.many} ${yes(s.name)}.` : `${cap(share(v))}${/ in /.test(share(v)) ? '' : ' of'} ${run.many} ${yes(s.name)}.`, open };
      return { text: `${cap(yes(s.name))} ${v === null ? 'some of the time' : `with chance ${share(v)}`}.`, open };
    }
    const except = s.avoid.length ? ` except ${list(s.avoid.map(noun))}` : '';
    if (s.things) {
      if (s.things.length === 1) return { text: `${cap(noun(s.name))} is ${typeof s.things[0] === 'string' ? '' : 'number '}${s.things[0]}.`, open };
      const kinds = [...new Set(s.things.map(String))];
      return { text: `${cap(noun(s.name))}: ${kinds.length === s.things.length ? list(kinds).replace(/ and ([^ ]+)$/, ' or $1') : s.things.join(', ')}${except}, each as likely.`, open };
    }
    const n = amount(s.from, String);
    if (n === null) open.push(...missing(s.from));
    if (s.lowest) return { text: `${cap(noun(s.name))}: always the lowest number from 1 to ${n ?? '?'}${except}.`, open };
    return { text: `${cap(noun(s.name))}: any number from 1 to ${n ?? '?'}${except}, each as likely.`, open };
  }

  const ask = (e) => (rule.ask?.question ? `Ask: ${rule.ask.question.replace(/^ask:?\s*/i, '')}` : run.who && isFlag(e) ? `Ask: what share of them ${yes(e.name)}?` : `Ask: in what share of them ${condition(e)}?`);
  return { step, ask, condition, yes, no, noun };
}

// ---------------------------------------------------------------- what the rule says

const quantity = { equals: '', 'more than': 'more than ', 'less than': 'less than ', 'at least': 'at least ', 'at most': 'at most ' };

export function claimAt(rule, values) {
  const v = saysAt(rule.claim, values);
  if (rule.claim.kind !== 'equals' && v.equals(F('1/2'))) return rule.claim.kind === 'more than' ? 'more than half' : rule.claim.kind === 'less than' ? 'less than half' : `${quantity[rule.claim.kind]}half`;
  return `${quantity[rule.claim.kind]}${percent(v)}`;
}

// The rule written back, once, for every case at the same time.
export function claimInWords(rule, known) {
  const { claim } = rule;
  if (isPairClaim(claim)) {
    const p = rule.params[claim.param];
    return {
      same: `the same, ${p.whatever ?? `whatever ${p.label.toLowerCase()}`}`,
      rises: `higher as ${p.more ?? `${p.label.toLowerCase()} goes up`}`,
      falls: `lower as ${p.more ?? `${p.label.toLowerCase()} goes up`}`,
      changes: `different as ${p.more ?? `${p.label.toLowerCase()} goes up`}`,
    }[claim.kind];
  }
  const need = [...names(claim.expr)];
  if (need.every((n) => n in known)) {
    const at = claimAt(rule, Object.fromEntries(need.map((n) => [n, F(known[n])])));
    return (need.length > 1 || claim.expr.op !== 'name') && rule.claimWords ? `${rule.claimWords}, so ${at} here` : `${at}, every time`;
  }
  return rule.claimWords ?? printExpr(claim.expr);
}

// "1 in 10 people" but "0% of people", "1 in 6 times" but "35% of the time".
function put(param, text) {
  const line = param.say.replace('{}', text);
  return ['share', 'chance'].includes(param.type) ? line.replace(/(\d%) times\b/, '$1 of the time').replace(/(\d%) (?!of\b|and\b)(?=[a-z])/, '$1 of ') : line;
}

// One case, said out loud: "1 in 10 people have the disease".
export const caseInWords = (rule, values) => Object.entries(values)
  .map(([n, v]) => (v.isWhole && v.n === 1n && rule.params[n].one ? rule.params[n].one : put(rule.params[n], tick(rule.params[n], v))));

export const tick = (param, v) => (param.type === 'number' ? String(v) : ['share', 'chance'].includes(param.type) ? share(v) : percent(v));

// "between 1 in 10 and 1 in 2 people have the disease", for a narrowed claim.
export function claimedWhen(rule, grid, frame) {
  if (rule.whenWords) return rule.whenWords;
  const part = (axis, [lo, hi], count) => {
    if (!axis || (lo === 0 && hi === count - 1)) return null;
    const p = rule.params[axis.name], a = tick(p, axis.steps[lo]), b = tick(p, axis.steps[hi]);
    return put(p, lo === hi ? a : `between ${a} and ${b}`);
  };
  return [part(grid.x, frame.i, grid.columns), part(grid.y, frame.j, grid.rows)].filter(Boolean).join(' and ') || null;
}
