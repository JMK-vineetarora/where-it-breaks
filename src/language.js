// The whole story language. A story is a few lines of plain text built from
// four kinds of step, and this file reads it, checks it and runs it exactly.
//
//   pick NAME chance EXPR                          yes or no
//   pick NAME from EXPR [avoiding A, B] [lowest]   a whole number, 1 up to EXPR
//   pick NAME from {gold, silver}                  one of the things listed
//   count NAME in EXPR tries chance EXPR           how many tries come up yes
//   count NAME different in EXPR picks from EXPR   how many different values turn up
//   keep COND                                      the only way to condition
//   ask COND                                       the question, always the last line
//
// EXPR has numbers (3, 0.9, 90%, 1/10), names, + - * / ^, and `A if COND else B`.
// COND has == != < <= > >=, and, or, not, and the names of yes/no picks.
// A name that no step sets is a parameter: a number the search is free to move.

import { Fraction, F, ZERO, ONE } from './fraction.js';

const RESERVED = new Set(['pick', 'chance', 'from', 'avoiding', 'lowest', 'count', 'in', 'tries',
  'different', 'picks', 'keep', 'ask', 'if', 'else', 'and', 'or', 'not']);
const MAX_LINES = 14;
const MAX_WORLDS = 60000;
const MAX_TRIES = 1000;

export class StoryError extends Error {
  constructor(message, line = null) {
    super(line ? `Line ${line}: ${message}` : message);
    this.name = 'StoryError';
    this.line = line;
  }
}

// ---------------------------------------------------------------- reading

const TOKEN = /\s*(?:(\d+(?:\.\d+)?%?)|([A-Za-z_]\w*)|(==|!=|<=|>=|[-+*/^(){},<>]))/y;

class Tokens {
  constructor(text, line) {
    this.line = line;
    this.list = [];
    this.at = 0;
    const s = text.trimEnd();
    TOKEN.lastIndex = 0;
    for (let i = 0; i < s.length; i = TOKEN.lastIndex) {
      TOKEN.lastIndex = i;
      const m = TOKEN.exec(s);
      if (!m) this.fail(`I can't read "${s.slice(i).trim().slice(0, 12)}"`);
      this.list.push(m[1] ? { number: m[1] } : { word: m[2] ?? m[3] });
    }
  }
  fail(message) { throw new StoryError(message, this.line); }
  peek(...words) { return words.includes(this.list[this.at]?.word); }
  take(...words) { return this.peek(...words) ? this.list[this.at++].word : null; }
  need(word) { if (!this.take(word)) this.fail(`expected "${word}"${this.found()}`); }
  found() {
    const t = this.list[this.at];
    return t ? ` before "${t.word ?? t.number}"` : ' at the end of the line';
  }
  name() {
    const t = this.list[this.at];
    if (!t?.word || !/^[A-Za-z_]/.test(t.word)) this.fail(`expected a name${this.found()}`);
    if (RESERVED.has(t.word)) this.fail(`"${t.word}" is a word of the language, so it can't be a name`);
    this.at++;
    return t.word;
  }
  end() { if (this.at < this.list.length) this.fail(`there is something extra${this.found()}`); }
}

function readExpr(t) {
  const yes = readOr(t);
  if (!t.take('if')) return yes;
  const test = readOr(t);
  t.need('else');
  return { op: 'if', test, yes, no: readExpr(t) };
}
const chain = (next, ...ops) => (t) => {
  let a = next(t);
  for (let op; (op = t.take(...ops)); ) a = join(op, a, next(t));
  return a;
};
// "1/10" is one number, not a division to do later.
const join = (op, a, b) => (op === '/' && a.op === 'number' && b.op === 'number' && b.value.n
  ? { op: 'number', value: a.value.over(b.value) } : { op, a, b });
function readAtom(t) {
  if (t.take('(')) { const e = readExpr(t); t.need(')'); return e; }
  if (t.take('-')) return { op: '-', a: { op: 'number', value: ZERO }, b: readAtom(t) };
  const token = t.list[t.at];
  if (token?.number) { t.at++; return { op: 'number', value: F(token.number) }; }
  return { op: 'name', name: t.name() };
}
function readPower(t) {
  const a = readAtom(t);
  return t.take('^') ? { op: '^', a, b: readAtom(t) } : a;
}
const readProduct = chain(readPower, '*', '/');
const readSum = chain(readProduct, '+', '-');
function readCompare(t) {
  const a = readSum(t);
  const op = t.take('==', '!=', '<=', '>=', '<', '>');
  return op ? { op, a, b: readSum(t) } : a;
}
const readNot = (t) => (t.take('not') ? { op: 'not', a: readNot(t) } : readCompare(t));
const readAnd = chain(readNot, 'and');
const readOr = chain(readAnd, 'or');

function readStep(t) {
  if (t.take('pick')) {
    const name = t.name();
    if (t.take('chance')) return { kind: 'pick', name, chance: readExpr(t) };
    t.need('from');
    const step = { kind: 'pick', name, avoid: [], lowest: false };
    if (t.take('{')) {
      step.things = [];
      do {
        const token = t.list[t.at];
        if (token?.number) { t.at++; step.things.push(F(token.number)); } else step.things.push(t.name());
      } while (t.take(','));
      t.need('}');
    } else step.from = readExpr(t);
    if (t.take('avoiding')) do step.avoid.push(t.name()); while (t.take(','));
    if (t.take('lowest')) step.lowest = true;
    return step;
  }
  if (t.take('count')) {
    const name = t.name();
    if (t.take('different')) {
      t.need('in');
      const picks = readExpr(t);
      t.need('picks');
      t.need('from');
      return { kind: 'count', name, picks, from: readExpr(t) };
    }
    t.need('in');
    const tries = readExpr(t);
    t.need('tries');
    t.need('chance');
    return { kind: 'count', name, tries, chance: readExpr(t) };
  }
  if (t.take('keep')) {
    if (t.list[t.at]?.word === 'only') t.at++;
    return { kind: 'keep', cond: readExpr(t) };
  }
  if (t.take('ask')) return { kind: 'ask', cond: readExpr(t) };
  return t.fail('a step starts with pick, count, keep or ask');
}

export function readStory(source) {
  const steps = [];
  let ask = null;
  const lines = (Array.isArray(source) ? source : String(source).split(/[\n;]/));
  lines.forEach((raw, i) => {
    const text = raw.replace(/#.*/, '');
    if (!text.trim()) return;
    const t = new Tokens(text, i + 1);
    if (ask) t.fail('nothing can come after ask');
    const step = readStep(t);
    t.end();
    if (step.kind === 'ask') ask = step.cond; else steps.push(step);
    if (steps.length > MAX_LINES) t.fail(`a story has at most ${MAX_LINES} steps`);
  });
  if (!ask) throw new StoryError('The last line has to be a question that starts with ask.');
  if (!steps.length) throw new StoryError('A story needs at least one pick or count.');
  return finish(steps, ask);
}

// A single expression on its own, for claims such as "equals 1 - right".
export function readFormula(text) {
  const t = new Tokens(String(text), null);
  const e = readExpr(t);
  t.end();
  return e;
}

// ---------------------------------------------------------------- checking

export function names(e, out = new Set()) {
  if (!e || typeof e !== 'object' || e instanceof Fraction) return out;
  if (e.op === 'name') out.add(e.name);
  else for (const part of [e.a, e.b, e.test, e.yes, e.no]) names(part, out);
  return out;
}
const parts = (s) => [s.chance, s.from, s.tries, s.picks, s.cond].filter(Boolean);

// Works out which names are picks, which are listed things and which are
// parameters, and refuses a story that uses a pick before it happens.
function finish(steps, ask) {
  const later = new Map(steps.filter((s) => s.name).map((s, i) => [s.name, i]));
  const set = new Set(), things = new Set(), params = new Set();
  for (const s of steps) if (s.things) s.things.forEach((x) => typeof x === 'string' && things.add(x));
  const use = (list, where) => {
    for (const n of list) {
      if (set.has(n) || things.has(n)) continue;
      if (later.has(n)) throw new StoryError(`"${n}" is used in ${where} before it is picked.`);
      params.add(n);
    }
  };
  for (const s of steps) {
    for (const e of parts(s)) use(names(e), `the "${s.name ?? 'keep'}" step`);
    for (const n of s.avoid ?? []) {
      if (!set.has(n)) throw new StoryError(`"${s.name}" can't avoid "${n}", because "${n}" hasn't been picked yet.`);
    }
    if (s.name) {
      if (set.has(s.name)) throw new StoryError(`"${s.name}" is set twice.`);
      if (things.has(s.name)) throw new StoryError(`"${s.name}" is both a pick and a listed thing.`);
      set.add(s.name);
    }
  }
  use(names(ask), 'the question');
  return { steps, ask, params: [...params] };
}
export const rebuild = (steps, ask) => finish(steps, ask);

// ---------------------------------------------------------------- printing

const LEVEL = { if: 0, or: 1, and: 2, not: 3, '==': 4, '!=': 4, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '^': 7 };

export function printExpr(e, level = 0) {
  if (e.op === 'number') return printNumber(e.value, level);
  if (e.op === 'name') return e.name;
  const mine = LEVEL[e.op];
  let s;
  if (e.op === 'if') s = `${printExpr(e.yes, 1)} if ${printExpr(e.test, 1)} else ${printExpr(e.no, 0)}`;
  else if (e.op === 'not') s = `not ${printExpr(e.a, 3)}`;
  else s = `${printExpr(e.a, e.op === '^' ? mine + 1 : mine)} ${e.op} ${printExpr(e.b, mine + 1)}`;
  return mine < level ? `(${s})` : s;
}
function printNumber(v, level) {
  if (v.isWhole) return `${v}`;
  return level > LEVEL['*'] ? `(${v})` : `${v}`;
}
export function printStep(s) {
  if (s.kind === 'keep') return `keep ${printExpr(s.cond)}`;
  if (s.kind === 'count') {
    return s.picks
      ? `count ${s.name} different in ${printExpr(s.picks)} picks from ${printExpr(s.from)}`
      : `count ${s.name} in ${printExpr(s.tries)} tries chance ${printExpr(s.chance)}`;
  }
  if (s.chance) return `pick ${s.name} chance ${printExpr(s.chance)}`;
  const from = s.things ? `{${s.things.join(', ')}}` : printExpr(s.from);
  return `pick ${s.name} from ${from}${s.avoid.length ? ` avoiding ${s.avoid.join(', ')}` : ''}${s.lowest ? ' lowest' : ''}`;
}
export const printStory = (story) => [...story.steps.map(printStep), `ask ${printExpr(story.ask)}`].join('\n');

// ---------------------------------------------------------------- running

const numeric = (v) => {
  if (v instanceof Fraction) return v;
  if (v === true) return ONE;
  if (v === false) return ZERO;
  throw new StoryError(`"${v}" is a thing, not a number.`);
};
const boolean = (v) => {
  if (v === true || v === false) return v;
  throw new StoryError('That condition is a number, not a yes or no.');
};
const same = (a, b) => {
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  return numeric(a).equals(numeric(b));
};

export function evaluate(e, state, params) {
  const ev = (x) => evaluate(x, state, params);
  switch (e.op) {
    case 'number': return e.value;
    case 'name': return e.name in state ? state[e.name] : e.name in params ? params[e.name] : e.name;
    case 'if': return boolean(ev(e.test)) ? ev(e.yes) : ev(e.no);
    case 'and': return boolean(ev(e.a)) && boolean(ev(e.b));
    case 'or': return boolean(ev(e.a)) || boolean(ev(e.b));
    case 'not': return !boolean(ev(e.a));
    case '==': return same(ev(e.a), ev(e.b));
    case '!=': return !same(ev(e.a), ev(e.b));
  }
  const a = numeric(ev(e.a)), b = numeric(ev(e.b));
  switch (e.op) {
    case '+': return a.plus(b);
    case '-': return a.minus(b);
    case '*': return a.times(b);
    case '/': return a.over(b);
    case '^': {
      if (!b.isWhole || b.lt(ZERO) || b.gt(F(MAX_TRIES))) throw new StoryError(`I can only raise something to a whole number up to ${MAX_TRIES}, not ${b}.`);
      return new Fraction(a.n ** b.n, a.d ** b.n);
    }
    case '<': return a.lt(b);
    case '>': return a.gt(b);
    case '<=': return !a.gt(b);
    case '>=': return !a.lt(b);
  }
  throw new StoryError(`unknown operation ${e.op}`);
}

const chanceOf = (e, s, P) => {
  const p = numeric(evaluate(e, s, P));
  if (p.lt(ZERO) || p.gt(ONE)) throw new StoryError('A chance has to be between 0 and 1.');
  return p;
};
const wholeOf = (e, s, P, most) => {
  const n = numeric(evaluate(e, s, P));
  if (!n.isWhole || n.lt(ZERO) || n.gt(F(most))) throw new StoryError(`I need a whole number up to ${most} there, not ${n}.`);
  return Number(n.n);
};

// While a story runs, chances are kept as unreduced pairs that share a
// denominator, and only the totals are reduced. Same exact answer, much faster.
const weigh = (n, d) => ({ n, d });
class Tally {
  sums = new Map();
  add({ n, d }) { this.sums.set(d, (this.sums.get(d) ?? 0n) + n); return this; }
  with(other) { for (const [d, n] of other.sums) this.add({ n, d }); return this; }
  total() {
    const parts = [...this.sums].map(([d, n]) => new Fraction(n, d));
    return parts.length ? parts.reduce((a, b) => a.plus(b)) : ZERO;
  }
}

// Every way n tries can go, each with its exact chance: C(n,k) p^k (1-p)^(n-k).
function spread(n, p) {
  const all = p.d ** BigInt(n), powers = (x) => { const out = [1n]; for (let k = 0; k < n; k++) out.push(out[k] * x); return out; };
  const yes = powers(p.n), no = powers(p.d - p.n), out = [];
  let ways = 1n;
  for (let k = 0; k <= n; k++) {
    out.push(weigh(ways * yes[k] * no[n - k], all));
    ways = (ways * BigInt(n - k)) / BigInt(k + 1);
  }
  return out;
}
// How many different values turn up in n picks from m equally likely ones.
function variety(n, m) {
  let ways = [1n];
  for (let i = 0; i < n; i++) {
    const next = Array(Math.min(i + 1, m) + 1).fill(0n);
    ways.forEach((w, k) => {
      if (!w) return;
      if (k) next[k] += w * BigInt(k);
      if (k < m) next[k + 1] += w * BigInt(m - k);
    });
    ways = next;
  }
  const all = BigInt(m) ** BigInt(n);
  return ways.map((w) => weigh(w, all));
}

function advance(step, w, P, next, drop) {
  const put = (p, value) => { if (p.n) next.push({ p: w.p.d === 1n ? p : weigh(w.p.n * p.n, w.p.d * p.d), s: { ...w.s, [step.name]: value } }); };
  if (step.kind === 'keep') { if (boolean(evaluate(step.cond, w.s, P))) next.push(w); else drop(w); return; }
  if (step.kind === 'count') {
    const table = step.picks
      ? variety(wholeOf(step.picks, w.s, P, MAX_TRIES), wholeOf(step.from, w.s, P, 1e6))
      : spread(wholeOf(step.tries, w.s, P, MAX_TRIES), chanceOf(step.chance, w.s, P));
    table.forEach((p, k) => put(p, F(k)));
    return;
  }
  if (step.chance) {
    const p = chanceOf(step.chance, w.s, P);
    put(p, true);
    put(ONE.minus(p), false);
    return;
  }
  let choices = step.things ?? Array.from({ length: wholeOf(step.from, w.s, P, MAX_WORLDS) }, (_, i) => F(i + 1));
  choices = choices.filter((c) => !step.avoid.some((n) => same(c, w.s[n])));
  if (!choices.length) throw new StoryError(`There is nothing left to pick for "${step.name}".`);
  if (step.lowest) choices = choices.slice(0, 1);
  const each = weigh(1n, BigInt(choices.length));
  choices.forEach((c) => put(each, c));
}

// Runs the story once for every way it can go. Nothing is sampled.
// Returns the exact answer, plus how much of the whole falls in each group
// (marked or not, kept or not, yes or no), which is what the picture draws.
export function run(story, values = {}, mark = null) {
  const P = {};
  for (const name of story.params) {
    if (values[name] === undefined) throw new StoryError(`"${name}" needs a value.`);
    P[name] = F(values[name]);
  }
  const groups = new Map();
  const add = (w, kept, yes) => {
    const key = `${mark && w.s[mark] === true ? 'marked' : 'plain'} ${kept ? 'kept' : 'dropped'} ${yes ? 'yes' : 'no'}`;
    if (!groups.has(key)) groups.set(key, new Tally());
    groups.get(key).add(w.p);
  };
  let worlds = [{ p: weigh(1n, 1n), s: {} }];
  let ways = 0;
  for (const step of story.steps) {
    const next = [];
    for (const w of worlds) {
      advance(step, w, P, next, (gone) => { ways++; add(gone, false, false); });
      if (next.length > MAX_WORLDS) throw new StoryError('This story has too many possibilities to go through one by one.');
    }
    worlds = next;
  }
  for (const w of worlds) add(w, true, boolean(evaluate(story.ask, w.s, P)));
  const total = (which) => [...groups].filter(([key]) => which.test(key)).reduce((sum, [, tally]) => sum.with(tally), new Tally()).total();
  const kept = total(/ kept /), yes = total(/ kept yes$/);
  return {
    answer: !kept.n ? null : kept.equals(ONE) ? yes : yes.over(kept),
    kept, yes,
    ways: ways + worlds.length,
    // Only the picture needs these, so they are added up when it asks.
    get groups() { return new Map([...groups].map(([key, tally]) => [key, tally.total()])); },
  };
}
