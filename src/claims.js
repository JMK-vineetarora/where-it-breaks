// What a rule says, and when it counts as broken.
//
// About one case:            About how cases compare:
//   equals EXPR                same for every PARAM
//   more than EXPR             rises with PARAM
//   less than EXPR             falls with PARAM
//   at least EXPR              changes with PARAM
//   at most EXPR
//
// A rule that names a number breaks when it is more than 5 points wrong, so
// nobody is caught out over a rounding error. "More than" and "less than" are
// strict: exactly half is not "more than half". Comparisons are exact.

import { F, ZERO, ONE } from './fraction.js';
import { evaluate, readFormula, printExpr, names, StoryError } from './language.js';

export const TOLERANCE = F('5%');

const ONE_CASE = ['equals', 'more than', 'less than', 'at least', 'at most'];
const PAIRS = { 'same for every': 'same', 'rises with': 'rises', 'falls with': 'falls', 'changes with': 'changes' };

export function readClaim(text) {
  const s = String(text).trim();
  for (const kind of ONE_CASE) {
    if (s.startsWith(kind + ' ')) return { kind, expr: readFormula(s.slice(kind.length)) };
  }
  for (const [words, kind] of Object.entries(PAIRS)) {
    if (s.startsWith(words + ' ')) return { kind, param: s.slice(words.length).trim() };
  }
  throw new StoryError(`I don't know this kind of claim: ${s}`);
}
export function printClaim(c) {
  if (c.expr) return `${c.kind} ${printExpr(c.expr)}`;
  return `${Object.keys(PAIRS).find((w) => PAIRS[w] === c.kind)} ${c.param}`;
}
export const isPairClaim = (c) => !c.expr;
export const claimNames = (c) => (c.expr ? [...names(c.expr)] : [c.param]);

const clamp = (x) => (x.lt(ZERO) ? ZERO : x.gt(ONE) ? ONE : x);
export const saysAt = (claim, values) => clamp(evaluate(claim.expr, {}, values));

// One case: the rule's number against the world's.
export function judge(claim, world, values) {
  const says = saysAt(claim, values);
  const off = world.minus(says);
  const over = off.gt(ZERO) ? off : ZERO, under = off.lt(ZERO) ? off.abs() : ZERO;
  const [holds, gap] = {
    equals: [!off.abs().gt(TOLERANCE), off.abs()],
    'at least': [!under.gt(TOLERANCE), under],
    'at most': [!over.gt(TOLERANCE), over],
    'more than': [off.gt(ZERO), under],
    'less than': [off.lt(ZERO), over],
  }[claim.kind];
  return { holds, says, gap, exact: off.n === 0n };
}

// Two cases that differ only in one number, `low` having the smaller one.
export function judgePair(claim, low, high) {
  const up = high.minus(low);
  switch (claim.kind) {
    case 'same': return { holds: !up.abs().gt(TOLERANCE), gap: up.abs() };
    case 'rises': return { holds: up.gt(ZERO), gap: up.abs() };
    case 'falls': return { holds: up.lt(ZERO), gap: up.abs() };
    default: throw new StoryError(`${claim.kind} is not about a pair of cases`);
  }
}
