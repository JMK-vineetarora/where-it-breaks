import { test } from 'node:test';
import assert from 'node:assert/strict';
import { F } from '../src/fraction.js';
import { readStory, printStory, readFormula, printExpr, run, StoryError } from '../src/language.js';
import { crowd, percent, share } from '../src/crowd.js';

test('fractions read the ways people write them', () => {
  for (const [text, exact] of [['90%', '9/10'], ['0.1%', '1/1000'], ['0.25', '1/4'], ['1 in 10', '1/10'], ['3', '3'], ['-1/2', '-1/2']]) assert.equal(String(F(text)), exact);
  assert.throws(() => F('about half'), SyntaxError);
  assert.throws(() => F('1/0'), RangeError);
});

test('a story prints back to itself', () => {
  for (const text of [
    'pick sick chance prev\npick positive chance right if sick else 1 - right\nkeep positive\nask sick',
    'pick car from 3\npick you from {1}\npick host from 3 avoiding you, car lowest\nkeep host != car\nask you != car',
    'count days different in people picks from 365\nask days < people',
    'pick a from {x, y, y}\npick b chance 1/3 if a == x else 1/2 if a == y else 0\nkeep not (a == x and b) or b\nask b and (a == x or a == y)',
  ]) {
    const once = printStory(readStory(text));
    assert.equal(printStory(readStory(once)), once);
  }
  assert.equal(printExpr(readFormula('(a + b) * c - d / (e - f)')), '(a + b) * c - d / (e - f)');
  assert.equal(printExpr(readFormula('a - (b - c)')), 'a - (b - c)');
});

test('chances always add up to one', () => {
  const r = run(readStory('pick sick chance p\npick positive chance 1/3 if sick else 1/7\ncount n in 5 tries chance 2/9 if positive else p\nkeep n > 1\nask sick'), { p: '1/11' }, 'sick');
  assert.equal(String([...r.groups.values()].reduce((a, b) => a.plus(b))), '1');
});

test('mistakes are explained, with the line they are on', () => {
  const says = (text, pattern, values = {}) => assert.throws(() => run(readStory(text), values), (e) => e instanceof StoryError && pattern.test(e.message), text);
  says('pick x', /Line 1: expected "from"/);
  says('pick a chance 1/2', /starts with ask/);
  says('ask a', /at least one pick or count/);
  says('pick a chance 1/2\nask a\nkeep a', /Line 3: nothing can come after ask/);
  says('pick a chance 1/2 1/3\nask a', /something extra/);
  says('pick if chance 1/2\nask a', /can't be a name/);
  says('pick a chance 1/2\npick a chance 1/2\nask a', /set twice/);
  says('keep a\npick a chance 1/2\nask a', /before it is picked/);
  says('pick a chance p\nask a', /"p" needs a value/);
  says('pick a chance p\nask a', /between 0 and 1/, { p: '3/2' });
  says('pick a from 3\nask a', /number, not a yes or no/);
  says('pick a from {red}\nask a + 1 == 2', /a thing, not a number/);
  says('pick a from 1\npick b from 1 avoiding a\nask a == 1', /nothing left to pick/);
  says('pick a from 300\npick b from 300\nask a == b', /too many possibilities/);
  says('import os\nask a', /starts with pick, count, keep or ask/);
});

test('the crowd is the smallest whole one that shows the case', () => {
  const story = readStory('pick sick chance prev\npick positive chance right if sick else 1 - right\nkeep positive\nask sick');
  const at = (prev) => { const c = crowd(run(story, { prev, right: '90%' }, 'sick')); return [c.size, c.marked, c.kept, c.yes, c.exact].join(' '); };
  // The same ten sick people every time, in a bigger and bigger crowd.
  assert.deepEqual(['1/2', '1/5', '1/10', '1/20', '1/50', '1/100', '1/200'].map(at),
    ['20 10 10 9 true', '50 10 13 9 true', '100 10 18 9 true', '200 10 28 9 true', '500 10 58 9 true', '1000 10 108 9 true', '2000 10 208 9 true']);
  for (const prev of ['1/3', '1/7', '1/1000', '9/10', '13/97']) {
    const r = run(story, { prev, right: '99.9%' }, 'sick'), c = crowd(r);
    assert.equal(c.groups.reduce((n, g) => n + g.count, 0), c.size);
    assert.ok(Math.abs(c.yes / c.kept - r.answer.toNumber()) < 0.02 || c.size === 1000);
  }
});

test('percentages never round to a certainty', () => {
  assert.equal(percent(F('99999/100000')), '>99.9%');
  assert.equal(percent(F('1/100000')), '<0.1%');
  assert.equal(percent(F('1/12')), '8.3%');
  assert.equal(percent(F('1')), '100%');
  assert.equal(share(F('1/1000')), '1 in 1,000');
});
