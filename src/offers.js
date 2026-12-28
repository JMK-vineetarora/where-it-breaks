// What to offer someone whose sentence couldn't be read, so that a refusal is
// never a dead end. Nothing here is special: every line goes through the same
// reader as anything typed, and the tests check that it can be read.

import { DETECTORS } from './detectors.js';

// Whole rules, for somebody starting out. Common ones, right or wrong.
const LIKE = {
  test: ['If a test is 90% accurate, a positive means you’re 90% likely to be sick.', 'A positive on a good test means you probably have the disease.'],
  twice: ['If you test positive twice, you definitely have it.', 'If a test is 90% accurate, a positive means you’re 90% likely to be sick.'],
  negative: ['A negative test means you’re fine.', 'A negative on a 90% test means a 90% chance of being healthy.'],
  essay: ['If an AI detector is 90% accurate, 90% of the students it flags used AI.', 'If a detector flags an essay, it was written by AI.'],
  spam: ['If a spam filter catches 99% of spam, 99% of what it blocks is spam.', 'Everything in my spam folder is spam.'],
  smoke: ['If the smoke alarm goes off, there’s a fire.', 'If a smoke alarm is 95% accurate, there’s a 95% chance of fire when it rings.'],
  drugs: ['If a drug test is 99% accurate, someone who fails it is 99% likely to use drugs.', 'If you fail a drug test, you use drugs.'],
  drivers: ['If a breath test is 95% accurate, 95% of the drivers who fail it are drunk.', 'If you fail a breath test, you’re drunk.'],
  lies: ['If a lie detector is 90% accurate, 90% of the people it catches are lying.', 'If the lie detector says you’re lying, you’re lying.'],
  forecast: ['If the forecast is right 80% of the time and says rain, there’s an 80% chance of rain.', 'If the forecast says rain, it will rain.'],
  fraud: ['If a fraud system is 99% accurate, 99% of the payments it blocks are fraud.', 'If the bank blocks a payment, it’s fraud.'],
  faces: ['If face recognition is 99% accurate, someone it matches is 99% likely to be the right person.', 'If face recognition says it’s you, it’s you.'],
  factory: ['If an alarm catches 95% of faulty parts, a part that sets it off is 95% likely to be faulty.', 'If the scanner rejects a part, it’s faulty.'],
  tries: ['If something has a 1 in 10 chance, ten tries will get it.', 'If I send 100 applications with a 1% chance each, I’ll get a job.'],
  due: ['I’ve missed nine times, so the next one is more likely to win.', 'Every loss makes the next win more likely.'],
  rain: ['If there’s a 50% chance of rain on Saturday and 50% on Sunday, it will definitely rain this weekend.', 'If there’s a 20% chance of rain each day this week, it will rain.'],
  group: ['If 1 in 4 people have it, one of any four people has it.', 'If 1% of people have it, someone in a room of 100 has it.'],
  exam: ['If I’m 90% sure of each answer, I’m 90% sure I got them all right.', 'If I’m 95% sure of each of 20 answers, I’ll get them all right.'],
  steps: ['If every step works 95% of the time, the whole plan works 95% of the time.', 'A plan with 10 steps, each 90% likely to work, will probably work.'],
  streak: ['The longer a run of heads, the more likely tails is next.', 'After five heads in a row, tails is due.'],
  roulette: ['After five reds in a row, black is more likely.', 'Black is due after a long run of reds.'],
  half: ['If I flip a coin 10 times, I’ll get 5 heads.', 'The more you flip a coin, the closer you get to half heads.'],
  births: ['If a family has three girls, the next one will probably be a boy.', 'After four boys, a girl is due.'],
  children: ['If one of my two children is a boy, the other is a boy half the time.', 'If I have two kids and one is a boy, the other is probably a girl.'],
  birthday: ['With 23 people, a shared birthday is unlikely.', 'The chance that two people in a room share a birthday is the number of people divided by 365.'],
  mine: ['In a class of 30, the chance someone shares my birthday is 30/365.', 'In a room of 365 people, someone must share my birthday.'],
  doors: ['Once the host opens a door, it’s 50-50 whether you switch or stay.', 'You should always switch doors.'],
  hospital: ['Big hospital or small, days with over 60% boys are equally common.', 'A small sample is just as reliable as a big one.'],
};
const ANYTHING = [LIKE.essay[0], LIKE.tries[0], LIKE.half[0], LIKE.exam[0]];

// Half a rule, for somebody whose last one just broke. The gap is theirs to
// fill, so these say what shape a rule can have and not what it should say. The
// second part of each is only there for the tests.
const SHAPES = {
  test: [['If the disease is rare, a positive is probably …', 'wrong'], ['The rarer the disease, the … a positive means.', 'less'], ['It depends on …', 'how common the disease is']],
  twice: [['If the disease is rare, two positives are probably …', 'wrong'], ['It depends on …', 'how common the disease is']],
  negative: [['If the disease is common, a negative is probably …', 'right'], ['It depends on …', 'how common the disease is']],
  essay: [['If few students use AI, most flagged students are …', 'innocent'], ['The rarer AI use is, the … a flag means.', 'less'], ['It depends on …', 'how many students use AI']],
  tries: [['The more tries, the …', 'better'], ['Ten tries gets it about … of the time.', '65%'], ['It’s never …', 'certain']],
  due: [['Every try has … chance.', 'the same']],
  rain: [['The more days there are, the …', 'likelier it is'], ['It’s about …', '75%']],
  group: [['The bigger the group, the …', 'likelier it is'], ['With four people, it’s about …', '68%']],
  exam: [['The more questions there are, the … likely I got them all right.', 'less'], ['With ten questions, I probably got … wrong.', 'one']],
  steps: [['The more steps there are, the … likely it all works.', 'less'], ['With ten steps, it probably …', 'fails']],
  streak: [['The next flip is always …', '50-50'], ['It doesn’t matter …', 'how many heads there were']],
  roulette: [['The next spin is always …', '50-50'], ['It doesn’t matter …', 'how many reds there were']],
  half: [['The more you flip, the … likely it’s exactly half.', 'less'], ['With 100 flips, I’ll get … half heads.', 'close to']],
  births: [['The next one is always …', '50-50']],
  children: [['The other is a boy … of the time.', 'a third'], ['The other is more likely a …', 'girl']],
  birthday: [['With 23 people, it’s …', 'about half'], ['The more people there are, the …', 'likelier it is']],
  mine: [['With 30 people, it’s about …', '8%'], ['The more people there are, the …', 'likelier it is']],
  doors: [['Switching wins … of the time.', 'two thirds'], ['You should …', 'switch']],
  hospital: [['The smaller the hospital, the … often it happens.', 'more']],
};
for (const [place, { rarer }] of Object.entries(DETECTORS)) {
  SHAPES[place] ??= [[`If ${rarer} rare, it’s probably …`, 'wrong'], [`The rarer ${rarer}, the … it means.`, 'less'], ['It depends on …', 'how common it is']];
}

export const rulesLike = (topic) => LIKE[topic] ?? ANYTHING;
export const shapesFor = (topic) => (SHAPES[topic] ?? []).map(([text]) => text);
export const everyOffer = { rules: { ...LIKE, anything: ANYTHING }, shapes: SHAPES };
