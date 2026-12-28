// Is each shipped story really the situation it says it is? Every one is
// compared with a formula worked out by hand, over its whole map.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { F, ONE } from '../src/fraction.js';
import { STORIES, SHELF, makeRule, withProgram, ownRule } from '../src/stories.js';
import { DETECTORS } from '../src/detectors.js';
import { layOut, examine, tryEdits, tryOnce } from '../src/search.js';
import { storyInWords, claimInWords, caseInWords } from '../src/words.js';
import { readSentence } from '../src/reader.js';

const power = (x, n) => { let r = ONE; for (let i = 0; i < n; i++) r = r.times(x); return r; };
const choose = (n, k) => { let r = 1n; for (let i = 1n; i <= BigInt(k); i++) r = (r * (BigInt(n) - i + 1n)) / i; return F(r); };
const not = (x) => ONE.minus(x);
const N = (v) => Number(v.n);
// The chance that the number of heads in n fair flips passes a test.
const heads = (n, passes) => { let sum = F(0); for (let k = 0; k <= n; k++) if (passes(k)) sum = sum.plus(choose(n, k).times(power(F('1/2'), n))); return sum; };
const bayes = (prev, hit, slip) => prev.times(hit).over(prev.times(hit).plus(not(prev).times(slip)));

const BY_HAND = {
  'test/alike': ({ prev, right }) => bayes(prev, right, not(right)),
  'test/catches': ({ prev, right, alarm }) => bayes(prev, right, alarm),
  'twice/alike': ({ prev, right }) => bayes(prev, power(right, 2), power(not(right), 2)),
  'negative/alike': ({ prev, right }) => bayes(not(prev), right, not(right)),
  'tries/plain': ({ p, n }) => not(power(not(p), N(n))),
  'rain/plain': ({ p, n }) => not(power(not(p), N(n))),
  'group/plain': ({ p, n }) => not(power(not(p), N(n))),
  'half/exactly': ({ n }) => heads(N(n), (k) => 2 * k === N(n)),
  'half/close': ({ n }) => heads(N(n), (k) => 10 * k >= 4 * N(n) && 10 * k <= 6 * N(n)),
  'exam/plain': ({ p, n }) => power(p, N(n)),
  'steps/plain': ({ p, n }) => power(p, N(n)),
  'streak/plain': () => F('1/2'),
  'births/plain': () => F('1/2'),
  'due/plain': ({ p }) => p,
  'roulette/plain': () => F('18/37'),
  'doors/knows': () => F('2/3'),
  'children/asked': () => F('1/3'),
  'children/met': () => F('1/2'),
  'children/older': () => F('1/2'),
  'birthday/plain': ({ people }) => { let none = ONE; for (let i = 0; i < N(people); i++) none = none.times(F(365 - i).over(F(365))); return not(none); },
  'mine/plain': ({ people }) => not(power(F('364/365'), N(people))),
  'hospital/plain': ({ births }) => heads(N(births), (k) => 5 * k > 3 * N(births)),
};

// Every other detector is the medical test with other names in it.
for (const place of Object.keys(DETECTORS)) for (const reading of ['alike', 'catches']) BY_HAND[`${place}/${reading}`] = BY_HAND[`test/${reading}`];

for (const [id, story] of Object.entries(STORIES)) {
  for (const reading of Object.keys(story.readings)) {
    test(`${id}/${reading} matches the formula worked out by hand`, () => {
      const rule = makeRule('', { story: id, reading, claim: 'equals 1/2' });
      const cells = examine(rule, null, layOut(rule)).grid.cells;
      for (const c of cells) assert.equal(String(c.world), String(BY_HAND[`${id}/${reading}`](c.values)), JSON.stringify(c.values, (k, v) => (typeof v === 'bigint' ? String(v) : v)));
    });
  }
}

test('one change to the story lands where the puzzle’s variants do', () => {
  const doors = tryEdits(makeRule('', { story: 'doors', claim: 'equals 1/2' }), {});
  assert.equal(String(doors.find((e) => e.id === 'drop:host:car').world), '1/2');
  const twice = tryEdits(makeRule('', { story: 'test', claim: 'equals right' }), { prev: F('1/10'), right: F('90%') });
  assert.equal(String(twice[0].world), String(BY_HAND['twice/alike']({ prev: F('1/10'), right: F('90%') })));
});

test('every shipped story prints as clean English', () => {
  const rules = [...SHELF.map((text) => makeRule(text, readSentence(text).found)),
    ...Object.entries(STORIES).flatMap(([story, { readings }]) => Object.keys(readings).map((reading) => makeRule(story, { story, reading, claim: 'equals 1/2' })))];
  for (const rule of rules) {
    const { text } = rule;
    const grid = layOut(rule);
    const lines = [...storyInWords(rule, {}), ...storyInWords(rule, grid.cells[0].values)].map((l) => l.text);
    for (const line of [...lines, claimInWords(rule, {}), ...caseInWords(rule, grid.cells[0].values)]) assert.doesNotMatch(line, /undefined|null|\[object|\{\}|NaN|_/, `${text}: ${line}`);
  }
});

test('a corrected story has to fit the rule, and has to run', () => {
  const rule = makeRule(SHELF[3], { story: 'streak', claim: 'rises with length', typed: {} });
  assert.throws(() => withProgram(rule, 'pick car from 4\nask car == 1'), /Your rule is about “heads in a row so far”, and this story never uses it/);
  const test = makeRule(SHELF[0], { story: 'test', claim: 'equals right', typed: { right: '90%' } });
  assert.throws(() => tryOnce(withProgram(test, 'pick a from 300\npick b from 300\npick x chance right\nask x')), /too many possibilities/);
  assert.throws(() => tryOnce(withProgram(test, 'pick sick chance 0\npick positive chance right if sick else 0\nkeep positive\nask sick')), /Nothing is left/);
  assert.ok(tryOnce(withProgram(test, 'pick sick chance prev\npick positive chance right if sick else 5%\nkeep positive\nask sick')));
});

test('a story written from scratch runs like any other', () => {
  const rule = tryOnce(ownRule('Umbrellas mean rain', 'pick rain chance p\npick umbrella chance 90% if rain else 20%\nkeep umbrella\nask rain', 'equals 90%'));
  const result = examine(rule);
  assert.equal(rule.mark, 'rain');
  assert.equal(String(result.inside.cells[0].world), String(bayes(F('1/10'), F('90%'), F('20%'))));
  const guessing = tryOnce(ownRule('Longer quizzes are harder to guess', 'count hits in questions tries chance 1/4\nask hits >= questions / 2', 'falls with questions'));
  assert.equal(guessing.params.questions.type, 'number');
  assert.throws(() => ownRule('x', 'pick rain chance p\nask rain', 'equals q'), /never uses it/);
});
