// Answers a list of stories with the first engine, for crosscheck.py.
import { readFileSync } from 'node:fs';
import { readStory, run, StoryError } from '../src/language.js';

const out = JSON.parse(readFileSync(0, 'utf8')).map(({ program, params }) => {
  try { const a = run(readStory(program), params).answer; return a === null ? 'nothing kept' : String(a); } catch (e) {
    if (e instanceof StoryError || e instanceof RangeError) return 'refused';
    return `crashed: ${e.message}`;
  }
});
process.stdout.write(JSON.stringify(out));
