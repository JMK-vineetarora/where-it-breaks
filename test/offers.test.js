// Everything the app offers somebody has to work when they press it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { everyOffer } from '../src/offers.js';
import { readSentence } from '../src/reader.js';
import { readAgain } from '../src/rewrite.js';
import { STORIES, makeRule, frameFrom } from '../src/stories.js';
import { layOut, examine } from '../src/search.js';

const testable = (text, found) => { const rule = makeRule(text, found), grid = layOut(rule), result = examine(rule, frameFrom(rule, grid), grid); assert.ok(result.claimed > 0, text); return result; };

test('every story has something to offer', () => {
  assert.deepEqual(Object.keys(STORIES).filter((id) => !everyOffer.rules[id] || !everyOffer.shapes[id]), []);
});
for (const [topic, rules] of Object.entries(everyOffer.rules)) {
  test(`the rules offered for ${topic} can be tested`, () => {
    for (const text of rules) {
      const found = readSentence(text)?.found;
      assert.ok(found, text);
      if (topic in STORIES && text === rules[0]) assert.equal(found.story, topic, text);
      testable(text, found);
    }
  });
}
for (const [topic, shapes] of Object.entries(everyOffer.shapes)) {
  test(`the half-finished rules offered for ${topic} can be finished`, () => {
    const start = everyOffer.rules[topic][0], before = makeRule(start, readSentence(start).found);
    for (const [shape, filling] of shapes) {
      assert.ok(shape.includes('…'), shape);
      const text = shape.replace('…', filling), found = readAgain(text, before)?.found;
      assert.ok(found, text);
      assert.equal(found.story, topic, text);
      testable(text, found);
    }
  });
}
