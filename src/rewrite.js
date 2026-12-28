// Reading a rule that has just been rewritten. After a break people write short
// things that lean on the story in front of them: "it depends how common it is",
// "with ten questions, probably not", "true positives over all positives". The
// story is already known here, so what's left is what is said about it.

import { F, ONE } from './fraction.js';
import { DETECTORS } from './detectors.js';
import { STORIES } from './stories.js';
import { tick } from './words.js';
import { readSentence, readTest, allUsed, hear, Sentence, TRY, ALMOST, LIKELY, DENIED, BLIND, DOES_NOT_MATTER, soundsLike, literal, said, isChance } from './reader.js';

const PEOPLE = '(?:people|persons?|guests|students|friends|classmates|kids|strangers|others|of us)';
const WRONG = /\b(?:wrong|mistakes?|miss(?:ed|es)?|slip\w*|fail\w*|breaks?|broken|(?:doesn't|won't|not) (?:work|hold|all|every\w*))\b/;
const NEVER = /\b(?:never win|nothing|no (?:win|wins|luck|drop)|miss(?:es|ing)?(?! (?:it|1|a|the next)\b)|lose every|(?:still )?(?:don't|won't|haven't|didn't) (?:have|got|get|win|had|won)(?: it| 1)?|dry|no rain|(?:doesn't|won't|not) rain|nobody|no ?one|none)\b/;
const ONE_MINUS = 'equals 1 - (1 - p) ^ n';

// For each story with a size to it: what the size is called, what the opposite
// of the question sounds like, which way the answer runs as the size grows, and
// the sum that gets it exactly right.
const SIZED = {
  tries: { size: 'n', most: '1000', unit: TRY, other: NEVER, grows: true, exact: ONE_MINUS },
  rain: { size: 'n', most: '30', unit: 'days?', other: NEVER, grows: true, exact: ONE_MINUS },
  group: { size: 'n', most: '1000', unit: PEOPLE, other: NEVER, grows: true, exact: ONE_MINUS },
  mine: { size: 'people', most: '1000', unit: PEOPLE, other: NEVER, grows: true, exact: 'equals 1 - (364/365) ^ people' },
  birthday: { size: 'people', most: '400', unit: PEOPLE, other: /\b(?:no ?(?:2|one|body)|nobody|all different)\b/, grows: true },
  exam: { size: 'n', most: '300', unit: '(?:questions?|answers?|mcqs?|problems?)', other: WRONG, grows: false, exact: 'equals p ^ n' },
  steps: { size: 'n', most: '300', unit: '(?:steps?|stages?|parts?|tasks?|links?|legs?|components?)', other: WRONG, grows: false, exact: 'equals p ^ n' },
  half: { size: 'n', most: '1000', unit: '(?:flips?|tosses|throws|times|coins?)', grows: false },
  hospital: { size: 'births', most: '300', unit: '(?:births|babies)', grows: false },
  streak: { size: 'length', most: '1000', unit: '(?:heads|tails|flips?|in a row)' },
  roulette: { size: 'length', most: '1000', unit: '(?:reds?|blacks?|spins?|in a row)' },
  births: { size: 'length', most: '1000', unit: '(?:girls?|boys?|in a row)' },
  due: { size: 'length', most: '1000', unit: '(?:misses|losses|tries|times|in a row)' },
};

// What a number is called by someone saying the answer depends on it.
const CALLED = {
  prev: /\bhow (?:common|rare|widespread|many|often)\b|\b(?:prevalence|base rate|rarity)\b|\b(?:number|share|amount) of\b|\bhow (?:sick|infected)\b/,
  right: /\bhow (?:good|accurate|reliable)\b|\b(?:accuracy|error rate)\b/,
  size: /\bhow (?:many|often|big|long|large)\b|\b(?:number|amount) of\b|\b(?:size|length)\b/,
  p: /\bhow (?:likely|common|sure|rare|good|reliable)\b|\bthe (?:odds|chances?)\b/,
};
const before = (q) => !q[1] && !q[3] && !q[4];
const DEPENDS = /\bdepend(?:s|ing)?\b|\bvar(?:y|ies)\b|\bchanges?\b|\bmatters\b|\b(?:need|needs|have|has|got|want) to (?:know|look at|consider|think about|ask)\b|\bneeds? the\b|\bwithout knowing\b|\bunless (?:you|i|we) know\b|\b(?:can't|cannot) (?:say|tell|know)\b/;
const WEAK = /\b(?:never|not|isn't|aren't|no) (?:a |an )?(?:guaranteed?|certain|sure|proof|definite|enough)\b|\b(?:doesn't|don't|won't|can't) (?:guarantee|prove)\b|\b(?:can|could|might|may) (?:still )?(?:be wrong|miss|fail|not)\b|\b(?:might|may|could) (?:still )?(?:not|never)\b|\bnot always\b/;

export function readAgain(text, rule) {
  const about = rule?.storyId ?? null;
  const sum = about && inFull(text, rule);
  if (sum) return sum;
  const first = readSentence(text, about);
  // A reading about some other story only wins if this one can't be read into it.
  const reading = first?.found?.story === about || !about ? first : [lean(text, rule), first].find((x) => x?.found) ?? lean(text, rule) ?? first;
  if (!reading?.found || reading.found.story !== about) return reading;
  return carry(sameNumber(reading, rule), text, rule);
}

// "90% as long as it's common", after a rule about a 90% test, still means the
// test's own number and not one that happens to be 90.
function sameNumber(reading, rule) {
  const { found } = reading, known = rule.typed?.right;
  if (known == null || found.typed?.right || found.claim !== `equals ${F(known)}`) return reading;
  const { right, ...frame } = found.frame ?? {};
  return { ...reading, found: { ...found, claim: 'equals right', typed: { ...found.typed, right: String(F(known)) }, frame, notes: [...(found.notes ?? []), 'I read that as the test’s own number, as before.'] } };
}

// The sum that gets it exactly right, however it is written: "0.9 to the tenth",
// "one minus the chance of missing every time", "90% x 90% x 90%".
function inFull(text, rule) {
  const about = rule.storyId, exact = SIZED[about]?.exact, s = new Sentence(text);
  if (!exact) return null;
  const bare = /^equals p/.test(exact) && s.has(/\bmultipl(?:y|ied|ying|ication)\b/);
  const power = bare || s.has(/\^|\bpower\b|\bto the (?:\d+(?:st|nd|rd|th)?|\w+th|n)\b|\btimes itself\b|\bmultipl\w+\b[^]*\b(?:itself|each|every|together|miss\w*)\b|(\d+%|0?\.\d+) ?(?:times|x|×|\*) ?\1/);
  const rest = s.has(/\b(?:1|100%) ?(?:minus|-)|\bsubtract\w*\b[^]*\bfrom (?:1|100%)(?!\w)|\btake\b[^]*\bfrom (?:1|100%)(?!\w)/);
  const missing = s.has(/\b(?:miss\w*|not|no|none|never|nobody|fail\w*|los\w+|dry|without)\b/);
  const none = s.has(/\bchance of (?:\w+ )?(?:failing|missing|losing|nothing|none|no \w+)\b/);
  const right = exact.startsWith('equals 1 -') ? (rest && (power || missing)) || (power && none) : power && !rest;
  return right ? { found: { story: about, reading: rule.readingId, claim: exact, typed: {}, frame: {}, notes: [], counts: true } } : null;
}

function lean(text, rule) {
  if (/^\W*(?:i'?m|i am|im) not sure\W*$|\bno idea\b|\bdon'?t know\b|\bidk\b/i.test(text.replace(/’/g, "'"))) return null;
  const about = rule.storyId, place = about in DETECTORS ? about : null;
  const claimOnly = text.replace(/,? \b(?:because|cause|cos)\b.*$/i, ''); // the claim, without the reasons
  const s = place ? hear(new Sentence(claimOnly), place) : new Sentence(claimOnly);
  const found = (claim, more = {}) => ({ found: { story: about, reading: rule.readingId, claim, typed: {}, frame: {}, notes: [], ...more } });
  if (s.has(/\b(?:not|isn't|never) (?:\d|half\b|a third\b|a quarter\b)/)) return { about, denied: true };

  const names = Object.keys(rule.params), size = SIZED[about]?.size;
  if (/^(?:due|streak|roulette|births)$/.test(about) && (s.has(DOES_NOT_MATTER) || s.has(/\b(?:never|doesn't|don't) (?:really |actually )?(?:change|matter|depend)\b/))) return found(about === 'streak' || about === 'births' ? 'equals 1/2' : 'same for every length');
  if (s.has(/\b(?:accuracy|test|tool)\b[^]*\b(?:alone|by itself|on its own)\b/) && names.includes('prev')) return found('changes with prev', { notes: ['I read that as: it also depends on how common it is.'] });
  if (s.has(DOES_NOT_MATTER) || s.has(DEPENDS)) {
    const param = names.find((n) => s.has(n === size ? CALLED.size : CALLED[n] ?? /$^/));
    if (param) return found(s.has(DOES_NOT_MATTER) || s.has(/\b(?:never|doesn't|don't) (?:really |actually )?(?:depend|vary|change)\b/) ? `same for every ${param}` : `changes with ${param}`);
    if (about === 'children') return { about, why: 'It does. Say which way you found out, such as “I met one of them” or “the older one is a boy”.' };
    if (about === 'doors') return { about, why: 'It does, if you mean what the host knows. Say what he does, such as “it’s 50-50 if he opens a door at random”.' };
    if (!s.has(DOES_NOT_MATTER)) return { about, why: 'Depends on what? Say which number changes the answer.' };
  }
  // "It only works if it's common", "it's wrong when it's rare": the same claim, about less.
  const only = /\b(?:(?:it|this|that|which|my rule|the rule)(?:'s| is)? |^ ?)?(?:only |just )?(works?|holds?|true|right|correct|wrong|fails?|breaks?)(?: only)? (?:if|when|for|as long as|with)\b/.exec(s.text);
  const yes = /^ ?(?:only )?(?:if|when|for|with) (.+?),? (?:then )?(?:yes|it(?:'s| is) (?:true|right|correct)|it (?:works|holds))\b/.exec(s.text)?.[1] ?? /^ ?only (?:if|when|for|with) (.+)$/.exec(s.text)?.[1];
  const partly = yes ?? (only && s.has(/\bonly\b|\bwrong\b|\bfails?\b|\bbreaks?\b|\bas long as\b/) && !s.has(/\b(?:positives?|negatives?)\b/) ? s.text.slice(only.index + only[0].length) : null);
  if (place || about === 'test' || about === 'twice' || about === 'negative') {
    if (s.has(/\bbayes\w*\b/) && !s.has(/=|\bpositives?\b/)) return { about, why: 'That’s the right tool. Now say what it tells you, or what it tells you to count.' };
    if (s.has(/\b(?:accuracy|test|tool)\b[^]*\b(?:(?:isn't|is not|not) enough|alone|by itself|on its own)\b/)) return found('changes with prev', { notes: ['I read that as: it also depends on how common it is.'] });
    if (s.has(WEAK) && !s.has(LIKELY)) return found('less than 1', { notes: ['I read that as less than 100%.'] });
    // The subject goes without saying: "only 90% when half of them are sick".
    if (s.has(/\b(?:positives?|negatives?)\b/)) return null;
    const whole = new Sentence('');
    const was = /^equals (?:right|[\d/%.]+)$/.test(rule.claimText) && (rule.claimText === 'equals right' ? rule.typed?.right && String(F(rule.typed.right)).replace('/', ' in ') : rule.claimText === 'equals 1' ? '100%' : rule.claimText.slice(7).replace('/', ' in '));
    if (partly && was) s.text = `means ${was}, ${!yes && /wrong|fail|break/.test(only[1]) ? 'unless' : 'if'} ${partly}`;
    whole.text = ` ${about === 'negative' ? 'a negative' : about === 'twice' ? '2 positives' : 'a positive'}: ${s.text.trim()} `;
    return allUsed(whole, readTest(whole, place ?? 'test'));
  }
  if (about === 'doors' && partly && BLIND.test(partly)) return found(rule.claimText, { reading: undefined, edit: 'drop:host:car' });
  if (partly && size) return about === 'half' ? null : same(s, partly, rule, found);
  return size ? allUsed(s, sized(s, rule, found)) : single(s, found);
}

// "Only for one question": the claim stays, the cases shrink.
function same(s, partly, rule, found) {
  const { size, unit, most } = SIZED[rule.storyId], rest = new Sentence('');
  rest.text = ` ${partly} `;
  const m = rest.take(new RegExp(`(?:\\b(more than|over|at least|fewer than|less than|under|up to|at most) )?\\b(\\d+)(?: or (?:more|fewer|less))? (?:more )?${unit}(?!\\w)`));
  if (!m) return null;
  const n = Number(m[2]), range = { 'more than': [n + 1, most], over: [n + 1, most], 'at least': [n, most], 'fewer than': [1, n - 1], 'less than': [1, n - 1], under: [1, n - 1], 'up to': [1, n], 'at most': [1, n] }[m[1]] ?? [n, n];
  return found(rule.claimText, { typed: { ...rule.typed, [size]: undefined }, frame: { [size]: range.map(String) } });
}

// Stories with nothing to vary: two children, three doors.
function single(s, found) {
  const number = s.takeNumber('\\bNUM\\b');
  if (isChance(number)) return s.has(/\b(?:stay|switch|girl)/) ? null : found(s.claims(number));
  if (s.has(LIKELY) && s.has(/\bgirl\b/) !== s.has(/\bboy\b/)) return found(s.has(/\bgirl\b/) ? 'less than 1/2' : 'more than 1/2');
  return null;
}

function sized(s, rule, found) {
  const about = rule.storyId, { size, unit, other, grows, exact, most } = SIZED[about];
  if (s.has(/\b(?:same|equal) (?:chance|odds|probability)\b|\bsame every (?:time|try)\b/) || (about === 'due' && s.has(/\bstill\b|\balways\b|\bsame\b/))) return found(`same for every ${size}`);

  if (about === 'birthday' && !s.take(/\b(?:there are )?\d+ pairs(?: of people)?\b/) && s.has(/\bpairs?\b/)) return found('equals people * (people - 1) / 730');

  // "It only adds up when there are few tries."
  if (exact === ONE_MINUS && s.has(/\badds? up\b|\btimes the (?:number|chance)\b/) && s.has(/\b(?:small|few|low|rare|tiny)\b/)) {
    const odds = s.has(/\b(?:chances?|odds|rare)\b/) && !s.has(new RegExp(`\\b(?:number|${unit})\\b`));
    return found('equals n * p if n * p < 1 else 1', { frame: odds ? { p: ['0', '1/20'] } : { n: ['1', '3'] }, notes: [`I read “small” as ${odds ? '1 in 20 or less' : '3 or fewer'}.`] });
  }

  // Which way it moves.
  const LATER = '(?! (?:likely|certain|sure|reliable|often|chance))';
  const more = s.take(new RegExp(`\\bthe (?:more|longer|bigger|larger|greater)\\b${LATER}(?: ${unit})?|\\b(?:more|extra|additional|another|each new|every new|longer) ${unit}\\b|\\bwith (?:each|every)(?: extra| more| new| additional)? ${unit}\\b|\\b(?:each|every) (?:extra|more|new|additional) ${unit}\\b|\\b(?:as|when) (?:the )?(?:\\w+ ){0,4}(?:grows?|goes up|increases?|rises|gets? (?:bigger|longer|larger))\\b`));
  const fewer = !more && s.take(new RegExp(`\\bthe (?:fewer|smaller|shorter|less)\\b${LATER}(?: ${unit})?|\\b(?:fewer|smaller|shorter) ${unit}\\b`));
  if (more || fewer) {
    const up = s.has(/\b(?:more|higher|better|bigger|greater|likelier|easier|safer|surer|closer|helps?|goes up|rises?|increases?|grows?|climbs?|improves?)\b/);
    const down = s.has(/\b(?:less|lower|worse|smaller|harder|riskier|rarer|goes down|falls?|drops?|decreases?|shrinks?)\b/);
    if (up === down) return null;
    const turned = other && s.has(other);
    return found(`${(up !== Boolean(turned)) === Boolean(more) ? 'rises' : 'falls'} with ${size}`);
  }
  const moves = /\b(?:goes|go|gets?|going|keeps going) (?:(down|lower|smaller|worse)|(up|higher|bigger|better))\b|\b(?:(drops|falls|shrinks|decreases)|(rises|grows|increases|climbs))\b/.exec(s.text);
  if (moves && !s.has(/\d/)) return found(`${Boolean(moves[1] ?? moves[3]) !== Boolean(other && s.has(other)) ? 'falls' : 'rises'} with ${size}`);
  if ((about === 'exam' || about === 'steps') && s.has(/\bless (?:\w+ )?than (?:each|any|its|the|1|a single|every)\b/) && !s.has(/\d/)) return found('less than p');
  const weak = s.has(WEAK) && !s.has(LIKELY);
  if (!weak && (s.has(DENIED) || s.has(/\bbut not\b|\bnot (?:of )?all\b/) && !s.has(LIKELY) || s.has(/\b(?:don't|doesn't|do not) (?:just |simply )?add\b/))) return { about, denied: true };

  // "With ten questions, probably not all of them."
  const typed = {}, frame = {}, notes = [];
  const often = about === 'half' ? null : s.takeNumber('\\bNUM (?:times|of the time|chance)\\b');
  const q = s.take(/\bgroups? of ()(\d+)\b/) ?? s.take(new RegExp(`(?:\\b(more than|over|at least|fewer than|less than|under|up to|at most|only up to) )?(?:\\b(?:about|around|just|only) )?\\b(\\d+)(?:\\+| or (more|fewer|less))? (?:more )?${unit}(?: or (more|fewer|less))?(?!\\w)`));
  const need = s.has(/\b(?:need|needs|takes?|have to have|requires?)\b/);
  let claim = null;
  // In "you'll get half", the half is what is counted, not how likely it is.
  const number = often ?? (about === 'half' ? s.takeNumber('\\bNUM (?:chance|likely|of the time)', '\\b(\\d+(?:\\.\\d+)?%|\\d+ in \\d+)(?! heads)') : s.takeNumber('\\bNUM\\b'));
  if (weak) { claim = 'less than 1'; notes.push('I read that as less than 100%.'); } else if (isChance(number)) claim = s.claims(number, Boolean(other && s.has(other))).replace(/(\S+)$/, (v) => (other && s.has(other) ? String(ONE.minus(F(v))) : v));
  else {
    const close = about === 'half' && s.has(/\b(?:close|near|about|around|roughly|almost)\b/) && s.has(/\b(?:half|heads|\d+)\b/), level = about === 'half' && !close && s.has(/\b(?:exactly |just |always )?(?:half|even|equal)\b/);
    const sound = close || (level && !soundsLike(s)) ? { claim: 'equals 1', note: said.certain } : s.has(ALMOST) || s.has(/\b(?:nearly|almost|pretty) sure\b/) ? { claim: 'at least 95%', flip: 'at most 5%', note: said.almost } : soundsLike(s) ?? (s.has(/\b(?:will|works?|does it|is enough|be enough|be (?:sure|certain)|gets? (?:it|them all|all|1|you))\b/) ? { claim: 'equals 1', flip: 'equals 0', note: said.certain } : null);
    if (!sound) return null;
    notes.push(sound.note);
    claim = other && s.has(other) ? sound.flip : sound.claim;
    if (close && !q) return found(claim, { reading: 'close', notes, frame: s.has(/\b(?:enough|a lot|many|lots)\b/) ? { n: ['100', most] } : {} });
    if (close) return found(claim, { reading: 'close', notes, typed: Number(q[2]) % 2 ? {} : { n: q[2] } });
  }
  if (!claim) return null;
  const span = /\bbetween (\d+) and (\d+)\b/.exec(s.text);
  if (span && about === 'half') {
    const n = Number(q?.[2] ?? rule.typed?.n ?? 0);
    if (!n || Number(span[1]) * 10 !== 4 * n || Number(span[2]) * 10 !== 6 * n) return null;
    return found(claim, { reading: 'close', typed: { n: String(n) }, frame: { n: /^equals/.test(claim) ? [String(n), String(n)] : [String(n), most] }, notes });
  }
  const long = !q && s.has(/\b(?:long|big|large|many|lots of|enough|a lot)\b/), short = !q && s.has(/\b(?:short|small|few)\b/);
  if (long !== short) {
    const from = { half: '100', tries: '50', birthday: '50', mine: '200', group: '20', hospital: '100' }[about] ?? '10';
    frame[size] = long ? [from, most] : ['1', '3'];
    notes.push(long ? `I read that as ${from} or more.` : 'I read that as 3 or fewer.');
  }
  if (q && weak && before(q)) { frame[size] = ['1', q[2]]; typed[size] = q[2]; } else if (q) {
    const [, first, digits, after, later] = q, side = after ?? later, n = Number(digits);
    if (n < 1 || n > Number(most)) return null;
    typed[size] = digits;
    if (/^(?:more than|over)$/.test(first)) {
      // "You need more than ten to be sure" says ten isn't enough.
      if (need) { claim = { 'equals 1': 'less than 1', 'at least 95%': 'less than 95%', 'more than 1/2': 'at most 1/2' }[claim] ?? claim; frame[size] = ['1', digits]; } else { frame[size] = [String(n + 1), most]; delete typed[size]; }
    } else if (first === 'at least' || side === 'more' || need) frame[size] = [digits, most];
    else if (/^(?:fewer|less|under)/.test(first)) { frame[size] = ['1', String(n - 1)]; delete typed[size]; } else if (/^(?:up to|at most|only)/.test(first) || side) frame[size] = ['1', digits];
    else if (/^equals/.test(claim)) frame[size] = [digits, digits];
    else frame[size] = /^(?:more|at least)/.test(claim) === grows ? [digits, most] : ['1', digits];
  }
  return found(claim, { typed, frame, notes });
}

// "Ten tries gets it two times in three" still means at 1 in 10, if that's what
// was being talked about. A number from the last version is kept when the new one
// makes a flat claim and doesn't say otherwise.
function carry(reading, text, rule) {
  const { found } = reading, before = rule.typed ?? {};
  // "If 1 in 10 have it, a positive is 50-50" is still about the 90% test.
  const flat = /^equals [\d/%.]+$/.test(found.claim) && !/^equals [01]$/.test(found.claim);
  if ('right' in STORIES[found.story].params && flat && before.right != null && !found.typed?.right && !found.frame?.right && found.frame?.prev && !/\b(?:any|whatever|no matter|always|regardless)\b/i.test(text)) {
    const right = String(F(before.right)), param = STORIES[found.story].params.right;
    return { ...reading, found: { ...found, typed: { ...found.typed, right }, frame: { ...found.frame, right: [right, right] }, notes: [...(found.notes ?? []), `I took it that ${param.say.replace('{}', tick(param, F(right)))}, as before.`] } };
  }
  if (!SIZED[found.story] || !/^(?:equals|more than|less than|at least|at most) [\d/%.]+$/.test(found.claim) || found.claim === 'less than 1') return reading;
  if (/\b(?:any|whatever|no matter|always|regardless|every time)\b/i.test(text)) return reading;
  const params = STORIES[found.story].params, kept = [];
  const typed = { ...found.typed }, frame = { ...found.frame };
  for (const name of Object.keys(params)) {
    if (before[name] == null || typed[name] != null || frame[name] || (found.story === 'half' && found.claim === 'equals 1')) continue;
    typed[name] = String(before[name]);
    literal(found.claim, typed, frame, [name], params[name].type === 'number' ? ['1', '1000'] : ['0', '1']);
    kept.push(params[name].say.replace('{}', tick(params[name], F(before[name]))));
  }
  return kept.length ? { ...reading, found: { ...found, typed, frame, notes: [...(found.notes ?? []), `I took it that ${kept.join(' and ')}, as before.`] } } : reading;
}
