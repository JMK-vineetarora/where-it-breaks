// The stories this tool ships with. Each one is a program in the four-step
// language plus the vocabulary to print it in English. The numbers, the
// verdicts and the counterexamples are never written here: they are computed.

import { readStory, readFormula, printExpr, printStory, names, StoryError } from './language.js';
import { readClaim, claimNames } from './claims.js';
import { DETECTORS } from './detectors.js';
import { editsOf } from './search.js';
import { F } from './fraction.js';

const PREV = {
  label: 'How common the disease is', type: 'share', axis: 'x', say: '{} people have the disease',
  whatever: 'however common the disease is', more: 'the disease gets more common',
};
const RIGHT = {
  label: 'How often the test is right', type: 'rate', axis: 'y', say: 'the test is right {} of the time',
  whatever: 'however good the test is', more: 'the test gets better',
};
const CATCHES = { ...RIGHT, label: 'How many sick people it catches', say: 'it catches {} of sick people', more: 'it catches more sick people' };
const ALARM = {
  label: 'How often it flags healthy people', type: 'slip', axis: 'y', say: 'it flags {} of healthy people',
  whatever: 'however often it flags healthy people', more: 'it flags more healthy people',
};
const PEOPLE = { one: 'person', many: 'people', who: true };
const SICK = { yes: 'have the disease', no: 'don’t have it' };
const POSITIVE = { yes: 'test positive', no: 'test negative' };

// A detector somewhere else: the medical test's program with other names in it.
function detector({ run, real: [real, is, isnt], goes: [flag, goes, quiet], common: [label, say, whatever, more], numbers, tool, catches, slips, twice, question }) {
  const program = (slip) => `pick ${real} chance prev\npick ${flag} chance right if ${real} else ${slip}\nkeep ${flag}\nask ${real}`;
  const right = { label: `How often the ${tool} is right`, type: 'rate', axis: 'y', say: `the ${tool} is right {} of the time`, whatever: `however good the ${tool} is`, more: `the ${tool} gets better` };
  return {
    run, mark: real,
    words: { [real]: { yes: is, no: isnt }, [flag]: { yes: goes, no: quiet } },
    params: {
      prev: { label, type: 'share', axis: 'x', say, whatever, more, ...numbers }, right,
      alarm: { label: slips[0], type: 'slip', axis: 'y', say: slips[1], whatever: 'however often it goes off by mistake', more: 'it makes more mistakes' },
    },
    ask: { question: question ?? `what share of them ${is}?`, yes: is, no: isnt },
    question: 'What does “accurate” mean here?', taken: 'By “accurate” I took you to mean',
    readings: {
      alike: { label: 'It’s right equally often either way', program: program('1 - right') },
      catches: { label: 'It’s how much it catches, and how often it goes off by mistake is a separate number', program: program('alarm'), params: { right: { ...right, label: catches[0], say: catches[1] } } },
    },
    edits: { [`again:${flag}`]: twice },
    claimWords: { 'equals right': `the same number as how often the ${tool} is right` },
  };
}

// A run of one thing, and what comes next.
function streak({ run, things, one, first = one.replace(/^a /, ''), unit, units, next, isnt, steps, familiar, question, chance = '1/2', every, label }) {
  const next_ = next[0];
  return {
    run,
    words: { [things]: { noun: things, single: one, unit, units }, [next_]: { yes: next[1], no: isnt } },
    params: {
      length: { label: `${things[0].toUpperCase()}${things.slice(1)} in a row so far`, type: 'number', steps, familiar, say: `after {} ${things} in a row`, one: `after 1 ${first}`, whatever: 'however long the run is', more: 'the run gets longer' },
    },
    says: { [`${things} == length`]: every },
    ask: { question, yes: next[1], no: isnt },
    readings: { plain: { label, program: `count ${things} in length tries chance ${chance}\nkeep ${things} == length\npick ${next_} chance ${chance}\nask ${next_}` } },
  };
}

// Several things that all have to go right.
const chain = ({ run, count, words, says, each, number, ask, one }) => ({
  run, words: { [count]: words }, says: { [`${count} == n`]: says }, ask,
  params: {
    p: { type: 'rate', axis: 'y', ...each },
    n: { type: 'number', axis: 'x', steps: [1, 2, 3, 5, 10, 20, 50], familiar: [10, 5, 20, 2, 3, 50, 1], ...number },
  },
  readings: { plain: { label: 'Each one is separate from the others', program: `count ${count} in n tries chance p\nask ${count} == n` } },
  claimWords: { 'equals p': one, 'equals p ^ n': 'the chance for one, multiplied by itself for every one of them' },
});

const RUNS = { steps: [1, 2, 3, 4, 5, 8, 10], familiar: [5, 1, 10, 3, 2, 4, 8] };

export const STORIES = {
  test: {
    run: PEOPLE, mark: 'sick',
    words: { sick: SICK, positive: POSITIVE },
    params: { prev: PREV, right: RIGHT, alarm: ALARM },
    ask: { question: 'what share of them have the disease?', yes: 'have the disease', no: 'are healthy' },
    question: 'What does “accurate” mean here?', taken: 'By “accurate” I took you to mean',
    readings: {
      alike: {
        label: 'It’s right equally often for sick and healthy people',
        program: 'pick sick chance prev\npick positive chance right if sick else 1 - right\nkeep positive\nask sick',
      },
      catches: {
        label: 'It’s how many sick people it catches, and how many healthy people it flags is a separate number',
        program: 'pick sick chance prev\npick positive chance right if sick else alarm\nkeep positive\nask sick',
        params: { right: CATCHES },
      },
    },
    edits: { 'again:positive': 'They test positive twice, on two separate tests' },
    claimWords: { 'equals right': 'the same number as how often the test is right' },
  },

  twice: {
    run: PEOPLE, mark: 'sick',
    words: { sick: SICK, positive: POSITIVE, again: { yes: 'test positive the second time', no: 'test negative the second time' } },
    params: { prev: PREV, right: RIGHT },
    ask: { question: 'what share of them have the disease?', yes: 'have the disease', no: 'are healthy' },
    readings: {
      alike: {
        label: 'Two separate tests',
        program: 'pick sick chance prev\npick positive chance right if sick else 1 - right\npick again chance right if sick else 1 - right\nkeep positive and again\nask sick',
      },
    },
    says: { 'positive and again': 'who test positive both times' },
  },

  negative: {
    run: PEOPLE, mark: 'sick',
    words: { sick: SICK, positive: POSITIVE },
    params: { prev: PREV, right: RIGHT },
    ask: { question: 'what share of them are healthy?', yes: 'are healthy', no: 'have the disease' },
    readings: {
      alike: {
        label: 'It’s right equally often for sick and healthy people',
        program: 'pick sick chance prev\npick positive chance right if sick else 1 - right\nkeep not positive\nask not sick',
      },
    },
    edits: { 'again:positive': 'They test negative twice, on two separate tests' },
    claimWords: { 'equals right': 'the same number as how often the test is right' },
  },

  ...Object.fromEntries(Object.entries(DETECTORS).map(([id, place]) => [id, detector(place)])),

  tries: {
    run: { one: 'player', many: 'players', who: true },
    words: { wins: { noun: 'wins', single: 'a win', unit: 'try', units: 'tries' } },
    params: {
      p: { label: 'Chance of a win on each try', type: 'chance', axis: 'x', say: 'each try wins {} times', whatever: 'however good the odds', more: 'the odds get better' },
      n: { label: 'Number of tries', type: 'number', axis: 'y', say: 'there are {} tries', one: 'there’s 1 try', whatever: 'however many tries you get', more: 'you get more tries' },
    },
    ask: { question: 'what share of them win at least once?', yes: 'win at least once', no: 'never win' },
    readings: { plain: { label: 'Every try has the same chance', program: 'count wins in n tries chance p\nask wins >= 1' } },
    claimWords: { 'equals n * p if n * p < 1 else 1': 'the chance of one try times the number of tries', 'equals 1 - (1 - p) ^ n': '100% minus the chance of missing every time' },
  },

  rain: {
    run: { one: 'stretch', many: 'stretches' },
    words: { wet: { noun: 'wet days', single: 'wet', unit: 'day', units: 'days' } },
    params: {
      p: { label: 'Chance of rain each day', type: 'chance', axis: 'x', say: 'each day has a {} chance of rain', whatever: 'whatever the chance of rain', more: 'rain gets more likely' },
      n: { label: 'Number of days', type: 'number', axis: 'y', steps: [1, 2, 3, 5, 7, 10, 14, 30], familiar: [7, 2, 5, 3, 10, 14, 30, 1], say: 'it’s a stretch of {} days', one: 'it’s a single day', whatever: 'however many days there are', more: 'there are more days' },
    },
    says: { 'wet >= 1': 'it rains at least once' },
    ask: { question: 'in what share of them does it rain at least once?', yes: 'it rains at least once', no: 'it stays dry' },
    readings: { plain: { label: 'Each day is separate from the others', program: 'count wet in n tries chance p\nask wet >= 1' } },
    claimWords: { 'equals n * p if n * p < 1 else 1': 'the chance for one day times the number of days', 'equals 1 - (1 - p) ^ n': '100% minus the chance that every day stays dry' },
  },

  group: {
    run: { one: 'group', many: 'groups' },
    words: { cases: { noun: 'people who have it', line: (n, odds) => `Pick ${n} people at random. Each has it ${odds}.` } },
    params: {
      p: { label: 'How common it is', type: 'chance', axis: 'x', say: '{} people have it', whatever: 'however common it is', more: 'it gets more common' },
      n: { label: 'People in the group', type: 'number', axis: 'y', steps: [1, 2, 4, 5, 10, 20, 50, 100], familiar: [10, 100, 5, 20, 4, 2, 50, 1], say: 'there are {} people in the group', one: 'there’s 1 person in the group', whatever: 'however big the group is', more: 'the group gets bigger' },
    },
    says: { 'cases >= 1': 'at least one person has it' },
    ask: { question: 'in what share of them does at least one person have it?', yes: 'at least one person has it', no: 'nobody has it' },
    readings: { plain: { label: 'The group is picked at random', program: 'count cases in n tries chance p\nask cases >= 1' } },
    claimWords: { 'equals n * p if n * p < 1 else 1': 'how common it is times the number of people', 'equals 1 - (1 - p) ^ n': '100% minus the chance that nobody has it' },
  },

  half: {
    run: { one: 'person', many: 'people', who: true },
    words: { heads: { noun: 'heads', single: 'heads', unit: 'flip', units: 'flips' } },
    params: { n: { label: 'Number of flips', type: 'number', steps: [2, 4, 6, 10, 20, 50, 100], familiar: [10, 100, 20, 4, 50, 2, 6], say: 'each person flips {} times', whatever: 'however many flips there are', more: 'there are more flips' } },
    question: 'What counts as half?', taken: 'By “half” I took you to mean',
    readings: {
      exactly: { label: 'Exactly half', program: 'count heads in n tries chance 1/2\nask heads == n / 2', ask: { question: 'what share of them get exactly half heads?', yes: 'get exactly half', no: 'get more or fewer' } },
      close: {
        label: 'Between 40% and 60% heads', program: 'count heads in n tries chance 1/2\nask heads >= 40% * n and heads <= 60% * n', ask: { question: 'what share of them get between 40% and 60% heads?', yes: 'get close to half', no: 'are further off' },
        params: { n: { label: 'Number of flips', type: 'number', steps: [10, 20, 50, 100, 200, 300], familiar: [10, 100, 20, 50, 200, 300], say: 'each person flips {} times', whatever: 'however many flips there are', more: 'there are more flips' } },
      },
    },
  },

  exam: chain({
    run: { one: 'student', many: 'students', who: true }, count: 'correct',
    words: { noun: 'right answers', single: 'right', unit: 'answer', units: 'questions' }, says: 'get every question right',
    each: { label: 'How sure you are of each answer', say: 'you’re {} sure of each answer', whatever: 'however sure you are', more: 'you get surer' },
    number: { label: 'Number of questions', say: 'there are {} questions', one: 'there’s 1 question', whatever: 'however many questions there are', more: 'there are more questions' },
    ask: { question: 'what share of them get every question right?', yes: 'get them all right', no: 'get at least one wrong' }, one: 'the same number as for one answer',
  }),
  steps: chain({
    run: { one: 'attempt', many: 'attempts' }, count: 'working',
    words: { noun: 'steps that work', single: 'a success', unit: 'step', units: 'steps' }, says: 'every step works',
    each: { label: 'How often each step works', say: 'each step works {} of the time', whatever: 'however good each step is', more: 'each step gets better' },
    number: { label: 'Number of steps', say: 'there are {} steps', one: 'there’s 1 step', whatever: 'however many steps there are', more: 'there are more steps' },
    ask: { question: 'in what share of them does every step work?', yes: 'every step works', no: 'at least one step fails' }, one: 'the same number as for one step',
  }),

  streak: streak({
    run: { one: 'run of flips', many: 'runs' }, things: 'heads', one: 'heads', first: 'head', unit: 'flip', units: 'flips', ...RUNS, every: 'every flip so far is heads',
    next: ['tails', 'the next flip is tails'], isnt: 'the next flip is heads again', question: 'in what share of them is the next flip tails?', label: 'A fair coin',
  }),
  roulette: streak({
    run: { one: 'run of spins', many: 'runs' }, things: 'reds', one: 'red', unit: 'spin', units: 'spins', ...RUNS, every: 'every spin so far is red', chance: '18/37',
    next: ['black', 'the next spin is black'], isnt: 'the next spin isn’t black', question: 'in what share of them is the next spin black?', label: 'A wheel with one zero: 18 red, 18 black, 1 green',
  }),
  births: streak({
    run: { one: 'family', many: 'families' }, things: 'girls', one: 'a girl', unit: 'child', units: 'children', steps: [1, 2, 3, 4, 5, 6], familiar: [3, 1, 4, 2, 5, 6], every: 'every child so far is a girl',
    next: ['boy', 'the next child is a boy'], isnt: 'the next child is a girl too', question: 'in what share of them is the next child a boy?', label: 'Boys and girls equally likely',
  }),

  due: {
    run: { one: 'player', many: 'players', who: true },
    words: { misses: { noun: 'misses', single: 'a miss', unit: 'try', units: 'tries' }, win: { yes: 'win the next try', no: 'miss again' } },
    params: {
      length: { label: 'Misses in a row so far', type: 'number', axis: 'x', steps: [1, 2, 3, 5, 10, 20], familiar: [10, 5, 1, 3, 2, 20], say: 'after {} misses in a row', one: 'after 1 miss', whatever: 'however long the dry spell', more: 'the dry spell gets longer' },
      p: { label: 'Chance of a win on each try', type: 'chance', axis: 'y', say: 'each try wins {} times', whatever: 'however good the odds', more: 'the odds get better' },
    },
    says: { 'misses == length': 'who have missed every try so far' },
    ask: { question: 'what share of them win the next try?', yes: 'win the next try', no: 'miss again' },
    readings: { plain: { label: 'Every try has the same chance', program: 'count misses in length tries chance 1 - p\nkeep misses == length\npick win chance p\nask win' } },
  },

  doors: {
    run: { one: 'game', many: 'games' },
    words: { car: { noun: 'the car’s door' }, you: { noun: 'your door' }, host: { noun: 'the door the host opens' } },
    params: {},
    says: { 'host != car': 'the host shows a goat' },
    ask: { question: 'in what share of them does switching win?', yes: 'switching wins', no: 'staying wins' },
    readings: { knows: { label: 'The host never opens your door or the car’s', program: 'pick car from 3\npick you from {1}\npick host from 3 avoiding you, car\nkeep host != car\nask you != car' } },
    edits: {
      'drop:host:car': 'The host doesn’t know where the car is, and shows a goat by luck',
      'lowest:host': 'The host always opens the lowest-numbered door he can',
      'drop:host:you': null,
    },
  },

  children: {
    run: { one: 'family', many: 'families' },
    words: { first: { noun: 'the older child' }, second: { noun: 'the younger child' }, met: { noun: 'the child you meet' } },
    params: {},
    says: {
      'first == boy or second == boy': 'at least one child is a boy',
      'met == older and first == boy or met == younger and second == boy': 'the child you meet is a boy',
      'first == boy': 'the older child is a boy',
    },
    ask: { question: 'in what share of them are both children boys?', yes: 'both children are boys', no: 'the other child is a girl' },
    question: 'How did you find out that one is a boy?', taken: 'I took it that you found out like this',
    readings: {
      asked: { label: 'Someone who knows both said “at least one is a boy”', program: 'pick first from {boy, girl}\npick second from {boy, girl}\nkeep first == boy or second == boy\nask first == boy and second == boy' },
      met: { label: 'I met one of the two, picked by chance, and he’s a boy', program: 'pick first from {boy, girl}\npick second from {boy, girl}\npick met from {older, younger}\nkeep met == older and first == boy or met == younger and second == boy\nask first == boy and second == boy' },
      older: { label: 'I know the older one is a boy', program: 'pick first from {boy, girl}\npick second from {boy, girl}\nkeep first == boy\nask first == boy and second == boy' },
    },
  },

  birthday: {
    run: { one: 'room', many: 'rooms' },
    words: { days: { noun: 'birthdays', units: 'people' } },
    params: {
      people: { label: 'People in the room', type: 'number', steps: [2, 5, 10, 15, 20, 23, 30, 40, 50, 70], familiar: [23, 30, 50, 10, 20, 40, 5, 70, 2, 15], say: 'there are {} people in the room', whatever: 'however many people there are', more: 'more people come in' },
    },
    says: { 'days < people': 'two people share a birthday' },
    ask: { question: 'in what share of them do two people share a birthday?', yes: 'two people share a birthday', no: 'every birthday is different' },
    readings: { plain: { label: '365 days, each as likely', program: 'count days different in people picks from 365\nask days < people' } },
    claimWords: { 'equals people / 365': 'the number of people divided by 365', 'equals people * (people - 1) / 730': 'the number of pairs of people divided by 365' },
  },

  mine: {
    run: { one: 'room', many: 'rooms' },
    words: { matches: { noun: 'people with your birthday', line: (n, odds) => `Put ${n} other people in a room with you. Each has your birthday ${odds}.` } },
    params: {
      people: { label: 'Other people in the room', type: 'number', steps: [1, 10, 23, 30, 50, 100, 200, 365, 500], familiar: [30, 23, 100, 365, 50, 10, 200, 500, 1], say: 'there are {} other people in the room', one: 'there’s 1 other person in the room', whatever: 'however many people there are', more: 'more people come in' },
    },
    says: { 'matches >= 1': 'somebody shares your birthday' },
    ask: { question: 'in what share of them does somebody share your birthday?', yes: 'somebody shares your birthday', no: 'nobody does' },
    readings: { plain: { label: '365 days, each as likely', program: 'count matches in people tries chance 1/365\nask matches >= 1' } },
    claimWords: { 'equals people / 365': 'the number of people divided by 365', 'equals 1 - (364/365) ^ people': '100% minus the chance that everyone misses your birthday' },
  },

  hospital: {
    run: { one: 'day', many: 'days', prep: 'on' },
    words: { boys: { noun: 'boys', single: 'a boy', unit: 'birth', units: 'births' } },
    params: {
      births: { label: 'Births per day', type: 'number', steps: [5, 10, 15, 45, 100, 300], familiar: [15, 45, 10, 100, 5, 300], say: 'with {} births a day', whatever: 'whatever the size of the hospital', more: 'the hospital gets bigger' },
    },
    says: { 'boys > 3/5 * births': 'more than 60% of the babies are boys' },
    ask: { question: 'on what share of them are more than 60% of the babies boys?', yes: 'more than 60% are boys', no: '60% or fewer are boys' },
    readings: { plain: { label: 'Boys and girls equally likely', program: 'count boys in births tries chance 1/2\nask boys > 60% * births' } },
  },
};

// Rules people believe, in their own kind of words. They go through the same
// reader as anything a visitor types; nothing about them is special.
export const SHELF = [
  'If a test is 90% accurate, a positive means you’re 90% likely to be sick.',
  'If an AI detector is 90% accurate, 90% of the students it flags used AI.',
  'If something has a 1 in 10 chance, ten tries will get it.',
  'If I’m 90% sure of each answer, I’m 90% sure I got them all right.',
  'Once the host opens a door, it’s 50-50 whether you switch or stay.',
  'The longer a run of heads, the more likely tails is next.',
  'The chance that two people in a room share a birthday is the number of people divided by 365.',
  'If one of my two children is a boy, the other is a boy half the time.',
  'Big hospital or small, days with over 60% boys are equally common.',
  'If you test positive twice, you definitely have it.',
];

// Puts a reading of a sentence together with its story, ready to examine.
//   found: { story, reading, claim, typed, frame, when, notes }
export function makeRule(text, found) {
  const base = STORIES[found.story];
  if (!base) throw new StoryError(`There is no story called ${found.story}.`);
  const readingId = found.reading ?? Object.keys(base.readings)[0];
  const reading = base.readings[readingId];
  // A sentence can also mean the story with one of the search's own changes made to it.
  const edit = found.edit && editsOf(readStory(reading.program)).find((e) => e.id === found.edit);
  return assemble({
    ...base, ...reading, ...(edit && { program: printStory(edit.story) }),
    text, found, storyId: found.story, readingId, whenWords: found.whenWords ?? null, unsure: found.unsure ?? false,
    params: { ...base.params, ...reading.params },
    readings: edit ? [] : Object.entries(base.readings).map(([id, r]) => ({ id, label: r.label })),
    claimText: found.claim, claimWords: base.claimWords?.[found.claim],
    typed: found.typed ?? {}, frame: found.frame ?? {}, when: found.when ?? null,
    notes: [...(edit ? [`I took this to be the story where ${base.edits[found.edit].replace(/^The/, 'the')}.`] : []), ...(found.notes ?? [])], by: 'built-in',
    counts: found.counts ?? false, // the rule is the counting itself, so a changed story can't break it
  });
}

// The one shape everything downstream uses, whoever read the sentence.
export function assemble(r) {
  const story = readStory(r.program);
  const params = {};
  for (const name of story.params) {
    if (!r.params?.[name]) {
      const known = Object.keys(r.params ?? {});
      throw new StoryError(`Nothing says what “${name}” is. Give it a number${known.length ? `, or use ${known.join(' or ')}` : ''}.`);
    }
    params[name] = { ...r.params[name], typed: r.typed?.[name] ?? null };
  }
  const claim = readClaim(r.claimText), when = r.when ? readFormula(r.when) : null;
  for (const name of [...claimNames(claim), ...(when ? names(when) : [])]) {
    if (!params[name]) throw new StoryError(`Your rule is about “${r.params?.[name]?.label.toLowerCase() ?? name}”, and this story never uses it (it’s called “${name}”).`);
  }
  return { says: {}, words: {}, edits: {}, notes: [], readings: [], ...r, story, params, vocabulary: r.params, claim, when };
}

// If the question is about something settled before the evidence came in, the
// picture shows who it is from the start, the way it shows who is sick.
export function markOf(story) {
  const asked = story.ask.op === 'name' ? story.ask.name : null, kept = story.steps.findIndex((s) => s.kind === 'keep');
  return asked && kept > 0 && story.steps.findIndex((s) => s.name === asked) < kept ? asked : null;
}

// A story somebody wrote from scratch. Its own names are all the vocabulary it
// has, and how a free number is used says what kind of number it is.
export function ownRule(text, program, claimText) {
  const story = readStory(program), asked = printExpr(story.ask);
  const counts = new Set(story.steps.flatMap((s) => [s.tries, s.picks, s.from]).filter((e) => e?.op).flatMap((e) => [...names(e)]));
  const word = (name) => name.replaceAll('_', ' ');
  const params = Object.fromEntries(story.params.map((name, k) => [name, {
    label: word(name), type: counts.has(name) ? 'number' : 'chance', axis: k ? 'y' : 'x', say: `${word(name)} is {}`, whatever: `whatever ${word(name)} is`, more: `${word(name)} goes up`,
  }]));
  const words = Object.fromEntries(story.steps.filter((s) => s.chance && !s.tries).map((s) => [s.name, { yes: `${word(s.name)} is true`, no: `${word(s.name)} is false` }]));
  const single = words[asked];
  return assemble({
    text, program, params, claimText, words, storyId: null, by: 'you', mark: markOf(story), run: { one: 'run', many: 'runs' },
    ask: single ? { question: `in what share of them is ${word(asked)} true?`, ...single } : { question: `in what share of them is this true: ${asked}?`, yes: asked, no: 'it isn’t' },
  });
}

// Turns "between 1 in 10 and 1 in 2" into columns or rows of the map.
export function frameFrom(rule, grid) {
  const side = (axis, count) => {
    const range = axis && rule.frame?.[axis.name];
    if (!range) return [0, count - 1];
    const [lo, hi] = range.map(F);
    const at = axis.steps.flatMap((s, i) => (!s.lt(lo) && !s.gt(hi) ? [i] : []));
    return at.length ? [at[0], at.at(-1)] : [0, count - 1];
  };
  return { i: side(grid.x, grid.columns), j: side(grid.y, grid.rows) };
}

// The same rule in the same words, on a story the learner has corrected.
export const withProgram = (rule, program) => assemble({ ...rule, params: rule.vocabulary, program, when: null, whenWords: null, frame: {}, typed: Object.fromEntries(Object.entries(rule.typed ?? {})), edits: {} });
