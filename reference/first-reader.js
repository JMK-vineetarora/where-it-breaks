// The built-in reader exactly as it was when data/held-out.json was scored, kept so
// that the score can be repeated. The page uses src/reader.js, which came later.

// The built-in reader. It turns a sentence into one of the shipped stories plus
// a claim, using plain patterns and no model. It is careful in one direction:
// if it can't tell what is being claimed it says so, because a refusal costs a
// learner ten seconds and a wrong story costs them their trust.
//
// readSentence(text) returns
//   { found: { story, reading, claim, typed, frame, when, notes } }   it understood
//   { about: story }                       it knows the topic but not the claim
//   null                                   not something it knows

import { F, ONE } from '../src/fraction.js';

// ---------------------------------------------------------------- tidying

const SMALL = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

export function tidy(text) {
  return ` ${text.toLowerCase()} `
    .replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/\s+/g, ' ')
    .replace(new RegExp(`\\b(${Object.keys(TENS).join('|')})[- ](${Object.keys(SMALL).slice(1, 10).join('|')})\\b`, 'g'), (_, t, o) => TENS[t] + SMALL[o])
    .replace(new RegExp(`\\b(${Object.keys(TENS).join('|')})\\b`, 'g'), (t) => TENS[t])
    .replace(new RegExp(`\\b(${Object.keys(SMALL).join('|')})\\b`, 'g'), (o) => SMALL[o])
    .replace(/\b(?:a|1) hundred\b/g, '100').replace(/\b(?:a|1) thousand\b/g, '1000').replace(/\b(\d+) thousand\b/g, '$1000')
    .replace(/(\d),(\d{3})\b/g, '$1$2')
    .replace(/\s*(?:per ?cent|percent|pct)\b/g, '%').replace(/(\d)\s+%/g, '$1%')
    .replace(/\b(\d+)(?: times)? (?:out of|of every|in every|in each) (?:every )?(\d+)\b/g, '$1 in $2')
    .replace(/\b(\d+)\/(\d+)\b/g, '$1 in $2')
    .replace(/\b50 ?[-:] ?50\b|\b50 in 50\b|\bfifty fifty\b/g, '50-50')
    .replace(/\b(?:coin[- ](?:flip|toss)) (?:chance|odds)\b/g, '50-50');
}

const NUMBER = '\\d+ in \\d+|\\d+(?:\\.\\d+)?%|half|a third|2 thirds|a quarter|50-50';
const WORDS = { half: '1/2', '50-50': '1/2', 'a third': '1/3', '2 thirds': '2/3', 'a quarter': '1/4' };
const value = (s) => F(WORDS[s] ?? s);

// A sentence with pieces taken out as they are understood, so that the same
// number is never read twice.
class Sentence {
  constructor(text) { this.text = tidy(text); }
  has(re) { return re.test(this.text); }
  take(re) {
    const m = re.exec(this.text);
    if (m) this.text = `${this.text.slice(0, m.index)} # ${this.text.slice(m.index + m[0].length)}`;
    return m;
  }
  takeNumber(...patterns) {
    for (const p of patterns) {
      // A plain \b doesn't work next to a % sign, so numbers bring their own edges.
      const m = this.take(new RegExp(p.replace(/\\b(?=NUM)/g, '(?<![\\w.%])').replace(/NUM(?:\\b)?/g, `(${NUMBER})(?![\\w%])`)));
      if (m) return value(m.slice(1).find((g) => g && new RegExp(`^(?:${NUMBER})$`).test(g)));
    }
    return null;
  }
}
const isChance = (v) => v && !v.lt(F(0)) && !v.gt(ONE);

// ---------------------------------------------------------------- how sure the sentence sounds

const CERTAIN = /\b(definitely|certainly|for (?:sure|certain)|guarantee[sd]?|undoubtedly|no doubt|100%|always|have to|has to|must|can't be wrong|cannot be wrong|never wrong|can't miss|will (?:get|win|hit|land|come|have|do)|bound to|is certain|be certain|are certain|sure to|(?:you|i|they) (?:do )?have (?:it|the disease)(?= [.!,#]| $|[.!]))\b/;
const ALMOST = /\b((?:almost|nearly|virtually|practically|basically|pretty much|as good as) (?:certain(?:ly)?|definitely|always|never|sure|guaranteed|has it|have it|surely)|(?:very|highly|extremely|really) likely|almost surely|hardly ever wrong|rarely wrong|can be trusted|very sure|pretty sure)\b/;
const LIKELY = /\b(probably|likely|likelier|chances are|odds are|good chance|usually|mostly|most of the time|more often than not|mean(?:s)? (?:you|i|they)(?:'re| are|'m| am) (?:sick|ill|infected)|better than even)\b/;
const UNLIKELY = /\b(unlikely|improbable|probably (?:not|don't|doesn't|fine|healthy|wrong|a false)|(?:more likely|likely) (?:to be )?(?:wrong|false|healthy|fine|not|a false)|most(?:ly)? (?:of the )?(?:positives|positive (?:results|tests))? ?(?:are )?(?:false|wrong)|rarely|surprising|a coincidence|very small|tiny|slim|low chance)\b/;
const DENIED = /\b(?:doesn't|does not|don't|do not|isn't|is not|not) (?:necessarily |automatically |really |actually )?(?:mean|equal|the same|imply|tell|prove|guarantee|make)\b/;

const said = {
  certain: 'I read that as “it’s certain”.',
  almost: 'I read that as at least 95%.',
  likely: 'I read that as more than half.',
  unlikely: 'I read that as less than half.',
};
// "About as likely as not" words turned into a claim about the thing asked.
function soundsLike(s) {
  if (s.has(UNLIKELY)) return { claim: 'less than 1/2', flip: 'more than 1/2', note: said.unlikely };
  if (s.has(ALMOST)) return { claim: 'at least 95%', flip: 'at most 5%', note: said.almost };
  if (s.has(CERTAIN)) return { claim: 'equals 1', flip: 'equals 0', note: said.certain };
  if (s.has(LIKELY)) return { claim: 'more than 1/2', flip: 'less than 1/2', note: said.likely };
  return null;
}
// A typed number is an example only when the rule itself mentions it ("90% means
// 90%"). When the claim is a fixed number or a degree of certainty, the rule is
// about that number, or about it and everything stronger.
function literal(claim, typed, frame, names, ends) {
  for (const n of names) {
    if (typed[n] == null || frame[n]) continue;
    if (/^equals/.test(claim)) frame[n] = [typed[n], typed[n]];
    else if (/^(?:more than|at least)/.test(claim)) frame[n] = [typed[n], ends[1]];
    else if (/^(?:less than|at most)/.test(claim)) frame[n] = [ends[0], typed[n]];
  }
}
const DOES_NOT_MATTER = /\b(?:doesn't|does not|don't|do not|didn't|shouldn't|won't) (?:really |actually |even )?(?:matter|change|affect|make (?:a|any) difference|come into it)|\birrelevant\b|\bmakes? no difference\b|\bis (?:the )?same (?:for|whether|no matter|however|regardless)/;
const example = (n, more) => `I read ${n} as an example, so ${more}.`;

// ---------------------------------------------------------------- medical tests

const TESTING = /\b(tests?|tested|testing|screening|screen|scan|swab|kit|mammograms?|diagnos\w+)\b/;
const TEST_WORDS = /\b(positives?|negatives?|accura\w+|reliab\w+|correct\w*|catch\w*|detect\w*|false alarms?|disease|sick|ill|infect\w*|wrong|right)\b/;
const HEALTHY = /\b(false(?: alarm| positive)?s?|wrong|mistaken|a mistake|healthy|fine|safe|clear|(?:don't|doesn't|do not|does not|not) (?:actually )?(?:have|having)|not (?:sick|ill|infected)|disease[- ]free)\b/;

function readTest(s) {
  const notes = [];
  const typed = {}, frame = {};
  const negative = s.has(/\bnegatives?\b/) && !s.has(/\bfalse negatives?\b/) && !s.has(/\bpositives?\b/);
  const twice = s.has(/\b(twice|2 (?:positives?|tests)|both tests|2 (?:separate |different |independent )?tests|(?:second|2nd) (?:positive|test)|again|2 times|in a row)\b/);
  const story = negative ? 'negative' : twice ? 'twice' : 'test';
  const done = (claim, extra = {}) => {
    if (!/right|prev/.test(claim)) literal(claim, typed, frame, ['right', 'alarm'], ['0', '1']);
    return { found: { story, claim, typed, frame, notes, ...extra } };
  };

  // Rules about how the answer moves come first: they mention "common" and
  // "rare" as directions, not as conditions.
  const rare = s.has(/\brarer\b|\bless common\b|\bmore rare\b/), common = s.has(/\bcommoner\b|\bmore (?:common|widespread|people have)\b/);
  const mistakes = /\bthan (?:the )?(?:test(?:'s)?|its|their) ?(?:is |own )?(?:mistakes?|errors?|error rate|wrong|false alarms?|false positives?|failure rate)|\bthan (?:the )?(?:rate of |number of )?(?:mistakes|errors|false alarms|false positives|the error rate)/;
  if (s.has(mistakes)) {
    const sound = soundsLike(s);
    const rarer = s.has(/\brarer\b|\bless common\b|\bless often\b|\bfewer\b/), commoner = s.has(/\bcommoner\b|\bmore common\b|\bmore often\b/);
    if (rarer !== commoner) {
      const when = rarer ? 'prev < 1 - right' : 'prev > 1 - right';
      const flips = s.has(HEALTHY) && !s.has(UNLIKELY);
      const claim = s.has(/\bprobably (?:wrong|false|not|healthy)|more likely (?:wrong|false)|\bmore likely to be (?:wrong|false|healthy)\b/) ? 'less than 1/2' : sound ? (flips ? sound.flip : sound.claim) : null;
      if (claim) return done(claim, { when, whenWords: `the disease is ${rarer ? 'rarer' : 'more common'} than the test’s mistakes` });
    }
  }
  const direction = /\bthe (rarer|less common|more rare|commoner|more common|more widespread|more people have)\b.*?\bthe (less|lower|smaller|weaker|fewer|worse|more|higher|bigger|stronger|likelier|better|greater|surer)\b/.exec(s.text);
  const falling = /^(?:less|lower|smaller|weaker|fewer|worse)$/;
  let down = null;
  if (direction) down = falling.test(direction[2]) === /^(?:rarer|less common|more rare)$/.test(direction[1]) ? 'rises' : 'falls';
  else if (rare !== common && s.has(/\bwhen\b|\bif\b|\bas\b|\bfor\b/)) {
    if (s.has(/\bmeans? less\b|\bless (?:likely|reliable|trustworthy)\b|\bgoes down\b|\bdrops?\b/)) down = rare ? 'rises' : 'falls';
    else if (s.has(/\bmeans? more\b|\bmore (?:likely|reliable|trustworthy)\b|\bgoes up\b/)) down = rare ? 'falls' : 'rises';
  }
  if (down) return done(`${down} with prev`);
  if (s.has(/\bthe (?:better|more (?:accurate|reliable))\b[^.]*\btest\b[^.]*\bthe (?:more|higher|better|surer)\b/)) return done('rises with right');
  const rarity = /\b(?:how (?:common|rare|many people|widespread)|prevalence|base rate|rarity|how often (?:people|it))\b/;
  if (s.has(rarity) && s.has(DOES_NOT_MATTER) && !s.has(new RegExp(`(?:${NUMBER}).*(?:${NUMBER})`))) return done('same for every prev');
  if (s.has(/\b(?:depends?|depending|varies|changes) (?:up)?(?:on|with)?\b/) && s.has(rarity)) {
    return done(s.has(/\b(?:doesn't|does not|don't|do not|never) (?:really |actually )?(?:depend|vary|change)\b/) ? 'same for every prev' : 'changes with prev');
  }

  if (s.has(/\b(?:divided? (?:it |that |them )?by|out of|over|as a share of|as a fraction of|compared (?:to|with))\b.*\b(?:all|every(?:one|body)?|total)\b.*\bpositives?\b/) && s.has(/\b(?:sick|true|real|ill|infected|have it)\b/)) {
    return done('equals prev * right / (prev * right + (1 - prev) * (1 - right))');
  }
  if (s.has(/\b(?:multiply|multiplied|times|product)\b/) && s.has(rarity)) return done('equals prev * right');

  if (s.has(DENIED)) return { about: story, denied: true };

  // Numbers, each read once: how common, then how accurate, then the claim.
  const who = '(?:people|patients|the population|everyone|every(?:body)?|them|us|adults|women|men|children|students|those (?:tested|taking it))';
  const prev = s.takeNumber(
    `\\bNUM(?: of)?(?: the| all)? ?${who}?(?: (?:tested|on the ward|taking (?:it|the test)))? (?:actually |really )?(?:have|has|had|are (?:sick|infected|ill)|is (?:sick|infected)|carry|carries|catch|get|got)\\b(?! (?:a )?\\d)`,
    '\\b(?:affects?|hits|infects|found in|carried by|prevalence(?: (?:of|is))?|base rate(?: (?:of|is))?)(?: only| about| just| around)? NUM',
    '\\b(\\d+ in \\d+) (?:disease|illness|condition|infection|rarity)',
  );
  if (prev) {
    typed.prev = String(prev);
    frame.prev = [String(prev), String(prev)];
  }
  const alarm = s.takeNumber('\\bNUM(?: chance of(?: a)?| of)? ?false (?:positive|alarm)s?(?: rate)?', '\\bfalse (?:positive|alarm)s?(?: rate)?(?: (?:of|is|are|happen))? ?(?:about |only )?NUM', '\\bflags NUM of healthy');
  const catches = s.takeNumber('\\b(?:catches|detects|finds|picks up|spots)(?: about| up to)? NUM', '\\bNUM sensitiv\\w+', '\\bsensitivity(?: (?:of|is))? NUM');
  const right = catches ?? s.takeNumber(
    '\\bNUM[ -]*(?:accura\\w+|reliab\\w+|right|correct\\w*|effective|precise)\\b',
    '\\b(?:accura\\w+|reliab\\w+|right|correct\\w*|works)\\b[^#.,;]{0,14}?\\bNUM(?: of the time)?',
    '\\bNUM (?:tests?|screenings?|kits?|scans?)\\b',
  );
  if (right) typed.right = String(right);
  let reading = null;
  if (alarm || (catches && !alarm && s.has(/\bhealthy\b/))) reading = 'catches';
  if (alarm) typed.alarm = String(alarm);

  // Conditions such as "as long as it's common" narrow what is claimed.
  if (!prev) {
    const bare = s.text.replace(/\bhow (?:common|rare)\b|\bcommon (?:the|it)\b/g, ' ');
    if (/\b(?:half|50%|1 in 2)\b[^.#]{0,24}\b(?:people|patients|everyone|population|ward|them|tested)\b|\b(?:exactly|about|only) half\b/.test(bare) && (right || !new RegExp(NUMBER).test(bare.replace(/\bhalf\b/, '')))) {
      s.take(/\b(?:half|50%|1 in 2)\b/);
      frame.prev = ['1/2', '1/2'];
    } else if (/\b(?:isn't|is not|not) (?:too |very |that |so )?rare\b|\b(?:unless|except (?:if|when|for))\b[^.]*\brare\b/.test(bare)) { frame.prev = ['1/50', '9/10']; notes.push('I read “not rare” as 1 in 50 or more.'); }
    else if (/\bcommon\b/.test(bare)) { frame.prev = ['1/5', '9/10']; notes.push('I read “common” as 1 in 5 or more.'); }
    else if (/\brare\b/.test(bare)) { frame.prev = ['1/1000', '1/100']; notes.push('I read “rare” as 1 in 100 or fewer.'); }
  }
  if (!right && s.has(/\b(?:very|really|highly|extremely|super) (?:accurate|good|reliable)\b/)) { frame.right = ['99%', '99.9%']; notes.push('I read “very accurate” as 99% or better.'); }
  else if (!right && s.has(/\b(?:accurate|good|reliable) (?:test|screening)\b/)) { frame.right = ['90%', '99.9%']; notes.push('I read “good test” as 90% or better.'); }

  // What is claimed: a number, the accuracy itself, or a degree of certainty.
  const aboutHealthy = s.has(HEALTHY);
  const flip = negative ? !s.has(/\b(?:healthy|fine|safe|clear|not (?:sick|ill|infected)|(?:don't|doesn't|not) have|disease[- ]free|right|correct|trust)\b/) : aboutHealthy && !s.has(/\b(?:chance|likely|sure|certain|probability) (?:of being |to be |that (?:you|i) (?:are|'re) |of having |to have )?(?:sick|ill|infected|having it|have it)\b/);
  const number = s.takeNumber('\\bNUM[ -]*(?:likely|chance|probab\\w*|sure|certain\\w*|odds|risk|confident)', '\\b(?:chance|probability|likelihood|odds|risk)[^#]{0,40}?\\bNUM', '\\bNUM\\b');
  const ruleReading = reading ? { reading } : {};
  if (isChance(number)) {
    const v = flip ? ONE.minus(number) : number;
    if (right && v.equals(right)) {
      notes.push(example(`${percentText(right)} accurate`, `a 99% test would mean 99%`));
      return done('equals right', ruleReading);
    }
    if (twice && right && v.equals(ONE.minus(ONE.minus(right).times(ONE.minus(right))))) return done('equals 1 - (1 - right) * (1 - right)');
    return done(`equals ${v}`, ruleReading);
  }
  const same = /\b(?:equals?|equal to|same (?:as|number)|is|gives|tells|matches|as often as|just|means)\b[^#]{0,40}\b(?:accura\w+|hit rate|reliab\w+|how (?:good|accurate|often))\b|\b(?:accura\w+|hit rate|reliability)\b[^#]{0,40}\b(?:equals?|is|tells|gives|means|same)\b[^#]{0,40}\b(?:chance|probability|likely|likelihood|odds|sure)\b|\bas (?:likely|sure) as the test is\b/;
  if (s.has(same) && !flip) return done('equals right', ruleReading);
  const sound = soundsLike(s);
  if (sound && s.has(/\b(?:positives?|negatives?|result|wrong)\b/)) {
    // "Never wrong" and "almost never wrong" are about the test being right.
    const wrongness = s.has(/\b(?:never|hardly ever|rarely|almost never|basically never|can't|cannot) (?:be |gets? it |really |ever )?wrong\b/);
    const healthySense = flip && !wrongness && !s.has(UNLIKELY);
    if (!wrongness || !s.has(/\brarely wrong\b/)) notes.push(sound.note);
    if (wrongness) return done(s.has(/\b(?:almost|basically|hardly|rarely)\b/) ? 'at least 95%' : 'equals 1', ruleReading);
    return done(healthySense ? sound.flip : sound.claim, ruleReading);
  }
  return { about: story };
}
const percentText = (v) => `${Number((v.toNumber() * 100).toFixed(2))}%`;

// ---------------------------------------------------------------- repeated tries, streaks

const TRY = '(?:tries|try|attempts?|times|pulls?|goes|rolls?|tickets?|spins?|shots?|chances|games|throws?|draws?|boxes|packs)';
const DUE = /\b(due|overdue|bound to|has to come|have to come|must come|more likely|likelier|sooner or later|turn (?:has|is|will)|should come|will come)\b/;

function readTries(s) {
  const typed = {}, notes = [], frame = {};
  const done = (claim) => {
    if (/n \* p/.test(claim)) notes.push('I read that as: the chances add up. So half as many tries would work half the time.');
    else { literal(claim, typed, frame, ['n'], ['1', '1000']); literal(claim, typed, frame, ['p'], ['0', '1']); }
    return { found: { story: 'tries', claim, typed, frame, notes } };
  };
  const misses = s.has(/\b(?:miss(?:ed|es)?|lost|los(?:e|t|ing)|fail(?:ed|ing|ures?)?|without (?:a )?(?:win|hit|drop|winning)|dry spell|unlucky|bad luck|nothing)\b/);
  if (misses && s.has(new RegExp(`${DUE.source}|\\b(?:next|chances? (?:go(?:es)?|is|are) (?:up|better|higher)|better)\\b`))) {
    if (s.has(DOES_NOT_MATTER) || s.has(/\b(?:same|no (?:better|more likely)|doesn't care|no memory)\b/)) return { found: { story: 'due', claim: 'same for every length', typed: {}, notes } };
    const p = s.takeNumber('\\bNUM\\b');
    if (isChance(p) && p.n) typed.p = String(p);
    return { found: { story: 'due', claim: 'rises with length', typed, notes } };
  }
  if (s.has(DENIED) || s.has(/\b(?:not guaranteed|no guarantee|might not|may not|isn't certain)\b/)) return { about: 'tries', denied: true };
  const p = s.takeNumber('\\b(?:has|have|with|is|at|a|an|of)? ?(\\d+ in \\d+|\\d+(?:\\.\\d+)?%)(?= (?:chance|odds|probability|shot|drop|win))', '\\b(\\d+ in \\d+)\\b', '\\b(\\d+(?:\\.\\d+)?%)');
  const m = s.take(new RegExp(`\\b(\\d+) (?:more )?${TRY}\\b`)) ?? s.take(/\b(?:try|tries|play|roll|pull|buy|spin|do|open|draw)\w*(?: it| them)? (\d+)\b/) ?? s.take(/\bafter (\d+)\b/);
  const n = m ? F(m[1]) : null;
  if (!p && !n) return { about: 'tries' };
  if (p) typed.p = String(p);
  if (n && !n.gt(F(1000))) typed.n = String(n);
  const straight = 'equals n * p if n * p < 1 else 1';
  const total = p && n ? (p.times(n).gt(ONE) ? ONE : p.times(n)) : null;
  const claimed = s.takeNumber('\\bNUM\\b');
  if (isChance(claimed)) return done(total?.equals(claimed) ? straight : `equals ${claimed}`);
  if (s.has(/\b(?:add(?:s)? up|multipl(?:y|ied)|sum)\b/)) return done(straight);
  if (s.has(UNLIKELY)) { notes.push(said.unlikely); return done('less than 1/2'); }
  if (s.has(CERTAIN) || s.has(/\b(?:will|should|gets? (?:it|you|1)|get it|win|enough|works?)\b/)) {
    if (s.has(/\b(?:probably|likely)\b/)) { notes.push(said.likely); return done('more than 1/2'); }
    if (!total || total.equals(ONE)) return done(straight);
    return done('equals 1');
  }
  if (s.has(LIKELY)) { notes.push(said.likely); return done('more than 1/2'); }
  return { about: 'tries' };
}

function readStreak(s) {
  const roulette = s.has(/\b(?:red|reds|black|blacks|roulette)\b/) && !s.has(/\b(?:heads|tails|coin)\b/);
  const story = roulette ? 'roulette' : 'streak';
  const typed = {}, frame = {};
  const done = (claim, notes = []) => {
    if (typed.length && /^(?:more|less) than/.test(claim)) frame.length = [typed.length, '1000'];
    return { found: { story, claim, typed, frame, notes } };
  };
  // The streak side is whatever came up; the question is about the other side.
  const first = /\b(heads|tails|reds?|blacks?)\b/.exec(s.text)?.[1] ?? '';
  const side = first.startsWith('tail') ? 'heads' : 'tails';
  const m = s.take(/\b(\d+)(?: \w+)? (?:in a row|straight|times|heads|tails|reds|blacks)\b/) ?? s.take(/\bafter (\d+)\b/);
  if (m && F(m[1]).gt(F(0)) && !F(m[1]).gt(F(200))) typed.length = m[1];
  const again = s.has(/\b(?:again|another|keeps? going|continue|hot|stay)\b/) && !s.has(DUE);
  if (s.has(/\b(?:50-50|same|1 in 2|half|no memory|doesn't (?:remember|care|know|matter)|independent|still even)\b/) || s.has(DOES_NOT_MATTER)) return done(roulette ? 'same for every length' : 'equals 1/2');
  const number = s.takeNumber('\\b(\\d+(?:\\.\\d+)?%)');
  if (isChance(number)) return done(`equals ${number}`);
  if (s.has(/\bthe (?:longer|more)\b/) && (s.has(DUE) || s.has(/\bthe more\b|\bmore\b/))) return done(again ? 'falls with length' : 'rises with length');
  if (s.has(/\b(?:less likely|unlikely|can't (?:keep|continue)|won't)\b/) || s.has(DUE)) {
    if (typed.length) return done('more than 1/2', [side === 'heads' ? 'I swapped the sides: a run of tails works just like a run of heads.' : ''].filter(Boolean));
    return done('rises with length');
  }
  if (again && s.has(LIKELY)) return done('less than 1/2');
  return { about: story };
}

// ---------------------------------------------------------------- the puzzles

function readDoors(s) {
  const done = (claim, notes = []) => ({ found: { story: 'doors', claim, typed: {}, notes } });
  if (s.has(/\b(?:2 in 3|2 thirds|6[67](?:\.\d+)?%)/)) return done('equals 2/3');
  if (s.has(/\b(?:1 in 3|a third|33(?:\.\d+)?%)/) && s.has(/\bswitch/) && !s.has(/\bstay|stick|keep/)) return done('equals 1/3');
  if (s.has(/\b(?:1 in 3|a third|33(?:\.\d+)?%)/) && s.has(/\b(?:stay|stick|keep|your door|first door|original)/)) return done('equals 2/3');
  if (s.has(/\b(?:50-50|50%|half|1 in 2|equally|even|equal|same (?:chance|odds)|either)\b/) || s.has(DOES_NOT_MATTER)) return done('equals 1/2');
  if (s.has(/\b(?:should|always|better|best|more likely|doubles?|improves?|helps?|pays|wins? more|smart)\b/) && s.has(/\bswitch|chang|swap/) && !s.has(/\b(?:never|don't|shouldn't|not) (?:switch|change|swap)|pointless\b/)) return done('more than 1/2', ['I read that as: switching wins more than half the time.']);
  if (s.has(/\b(?:should|always|better|best|more likely|smart)\b/) && s.has(/\bstay|stick|keep|never (?:switch|change|swap)|don't (?:switch|change|swap)/)) return done('less than 1/2', ['I read that as: switching wins less than half the time.']);
  return { about: 'doors' };
}

function readChildren(s) {
  const older = s.has(/\b(?:older|oldest|eldest|elder|first(?:born)?|younger|youngest)\b/);
  const met = s.has(/\b(?:met|meet|saw|see|seen|opens? the door|answers? the door|introduc\w+|bumped|walk(?:s|ed|ing)? (?:in|with))\b/);
  const reading = older ? 'older' : met ? 'met' : 'asked';
  const done = (claim) => ({ found: { story: 'children', reading, claim, typed: {}, notes: [], unsure: !older && !met } });
  if (s.has(DENIED)) return { about: 'children', denied: true };
  if (s.has(/\b(?:1 in 3|a third|33(?:\.\d+)?%)/)) return done('equals 1/3');
  if (s.has(/\b(?:50-50|50%|half|1 in 2|equally likely|even (?:chance|odds)|just as likely|coin (?:flip|toss)|independent|doesn't (?:matter|affect|change))\b/)) return done('equals 1/2');
  if (s.has(/\b(?:more|probably|likely)\b[^.]*\b(?:girl|daughter)\b/)) return done('less than 1/2');
  if (s.has(/\b(?:more|probably|likely)\b[^.]*\b(?:boy|son)\b/)) return done('more than 1/2');
  return { about: 'children' };
}

function readBirthday(s) {
  const straight = 'equals people / 365';
  const typed = {}, frame = {};
  const done = (claim, notes = []) => {
    if (claim !== straight) literal(claim, typed, frame, ['people'], ['2', '365']);
    return { found: { story: 'birthday', claim, typed, frame, notes } };
  };
  if (s.has(/\b(?:divided by|out of|over|in|\/) ?365\b|\b(?:183|182|half of 365|half (?:the|as many)|366|367)\b/)) return done(straight);
  const m = s.take(/\b(?:class|room|group|party|team|office|crowd|bus|set|with|of) (?:of |with |only |just )?(\d+)\b/) ?? s.take(/\b(\d+) (?:\w+ )?(?:people|students|guests|players|friends|kids|children|of us|classmates|persons|random|strangers|colleagues)\b/);
  if (m && F(m[1]).gt(ONE) && !F(m[1]).gt(F(365))) typed.people = m[1];
  const number = s.takeNumber('\\bNUM\\b');
  if (isChance(number)) return done(`equals ${number}`);
  if (s.has(/\bthe (?:more|bigger|larger)\b.*\bthe (?:more|higher|bigger|greater|likelier)\b/)) return done('rises with people');
  if (s.has(/\b(?:unlikely|rare|rarely|coincidence|surpris\w+|small|low|slim|tiny|hardly|improbable|strange|weird|almost no|less than half|never)\b/)) return done('less than 1/2', [said.unlikely]);
  if (s.has(ALMOST)) return done('at least 95%', [said.almost]);
  if (s.has(CERTAIN)) return done('equals 1', [said.certain]);
  if (s.has(LIKELY) || s.has(/\bmore than half\b/)) return done('more than 1/2', [said.likely]);
  return { about: 'birthday' };
}

function readSize(s) {
  const done = (claim) => ({ found: { story: 'hospital', claim, typed: {}, notes: s.has(/\b(?:hospital|birth|bab(?:y|ies))/) ? [] : ['I’m using hospitals as the example: a day of births is a sample, and a big hospital has bigger samples.'] } });
  if (s.has(DOES_NOT_MATTER) || s.has(/\b(?:same|equally|equal|just as|as (?:reliable|accurate|good|likely|often|common) as|no difference|either way)\b/)) return done('same for every births');
  if (s.has(/\b(?:small(?:er)?|few(?:er)?|little)\b[^.]*\b(?:more|extreme|lopsided|swing|vary|unreliable|less reliable|noisy|wild)\b|\b(?:big(?:ger)?|larger?|more)\b[^.]*\b(?:less|fewer|closer|steadier|reliable|stable)\b/)) return done('falls with births');
  if (s.has(/\b(?:big(?:ger)?|larger?)\b[^.]*\bmore\b/)) return done('rises with births');
  return { about: 'hospital' };
}

// ---------------------------------------------------------------- choosing a topic

const TOPICS = [
  [/\bbirthdays?\b/, readBirthday],
  [/\bmonty\b|\bdoors?\b[^]*\b(?:host|switch\w*|goats?|car|prize|open\w*|chang\w+|stay\w*|stick|swap)\b|\b(?:host|switch\w*|goats?|prize)\b[^]*\bdoors?\b/, readDoors],
  [/\b(?:hospitals?|births|babies|newborns?)\b|\bsample(?:s| sizes?)?\b|\b(?:survey|poll)s?\b[^]*\b(?:size|small\w*|big\w*|large\w*|people)\b/, readSize],
  [/\b(?:child|children|kids?|siblings?|sons?|daughters?|boys?|girls?)\b/, readChildren],
  [/\b(?:heads|tails|coins?|roulette|reds?|blacks?)\b/, readStreak],
];

const READERS = {
  test: readTest, twice: readTest, negative: readTest, tries: readTries, due: readTries, streak: readStreak,
  roulette: readStreak, doors: readDoors, children: readChildren, birthday: readBirthday, hospital: readSize,
};

// `about` is the story already on the table, so that a rewrite such as "it
// depends on how common it is" doesn't have to mention the test again.
export function readSentence(text, about = null) {
  const own = readTopic(new Sentence(text));
  if (own?.found || !READERS[about]) return own;
  const again = READERS[about](new Sentence(text));
  return again?.found ? again : own ?? again;
}

function readTopic(s) {
  if (s.text.trim().length < 4) return null;
  if (s.has(TESTING) && s.has(TEST_WORDS)) return readTest(s);
  if (s.has(/\b(?:positives?|negatives?)\b/) && s.has(/\b(?:disease|sick|ill|infect\w+|results?|accura\w+|false|healthy|have it)\b/)) return readTest(s);
  for (const [topic, read] of TOPICS) if (s.has(topic)) return read(s);
  const chance = new RegExp(`\\b\\d+ in \\d+\\b|\\d%|\\bchance|\\bodds\\b|\\blucky?\\b|\\blottery\\b|\\braffle\\b`);
  if (s.has(chance) && s.has(new RegExp(`\\b${TRY}\\b|\\bafter \\d+\\b|\\bnext\\b|\\bdue\\b`))) return readTries(s);
  if (s.has(/\b(?:miss|lost|losing|fail)\w*\b|\bwithout (?:a )?(?:win|hit|drop|winning)\b/) && s.has(/\b(?:next|due)\b/) && s.has(new RegExp(`\\b${TRY}\\b|\\bwin\\b`))) return readTries(s);
  return null;
}
