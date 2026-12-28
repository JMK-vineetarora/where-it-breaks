// The built-in reader. It turns a sentence into one of the shipped stories plus
// a claim, using plain patterns and no model. It is careful in one direction:
// if it can't tell what is being claimed it says so, because a refusal costs a
// learner ten seconds and a wrong story costs them their trust.
//
// readSentence(text) returns
//   { found: { story, reading, claim, typed, frame, when, notes } }   it understood
//   { about: story, why }                  it knows the topic but not the claim
//   null                                   not something it knows

import { F, ONE } from './fraction.js';
import { DETECTORS } from './detectors.js';

// ---------------------------------------------------------------- tidying

const SMALL = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

// Slips people make in the words this has to recognise. What they typed stays on
// the screen as they typed it.
const SPELLING = [
  [/\bacc?urr?ate?\b|\baccur(?:ite|et|ete)\b|\baccuarate\b/g, 'accurate'], [/\bacc?urr?a(?:cy|cey|sy)\b/g, 'accuracy'],
  [/\bposs?iti?ve?(s?)\b|\bpostive(s?)\b/g, 'positive$1$2'], [/\bneg[ai]tive?(s?)\b/g, 'negative$1'],
  [/\b(?:desease|disease?|disese|diesease|diseese|deasease)\b/g, 'disease'],
  [/\b(?:likley|likly|liekly|lickely)\b/g, 'likely'], [/\b(?:probab?ly|probabley|probly|prolly|probally|propably)\b/g, 'probably'], [/\b(?:probabilt[iy]|probablity|propability|probabillity)\b/g, 'probability'],
  [/\b(?:definat(?:e?ly)|definit?ly|definetly|definetely|defiantly|deffinitely|def)\b/g, 'definitely'], [/\b(?:g[au]*[aeu]?r+[ae]n?tee?(d?|s?))\b/g, 'guarantee$1'], [/\bcertian/g, 'certain'],
  [/\b(?:birtday|brithday|birthady|b-?day)(s?)\b/g, 'birthday$1'], [/\bdete[ck]?t[eo]r(s?)\b/g, 'detector$1'], [/\b(?:chanse|chnace|chace)\b/g, 'chance'],
  // "your 90% likely", "its probably", "ill get one"
  [/\byour (?=(?:(?:about|only|almost|still|now) )?(?:\d+(?:\.\d+)?% (?:likely|sure|certain|going)|definitely|probably|certainly|likely|sick|ill|infected|almost certainly)\b)/g, "you're "],
  [/\bits (?=(?:\d|50|probably|likely|unlikely|definitely|certain|certainly|almost|always|still|due|not|just|basically|going|more likely|less likely|a \d|about|tails|heads|bound|the same|equally|even|impossible|guaranteed)\b)/g, "it's "],
  [/(?<!\b(?:are|is|am|be|the|being|was|were|get|got|feel|felt|very|really|not|seriously|actually|you're|i'm|he's|she's) )\bill (?=(?:get|win|have|hit|roll|pass|see|land|be|probably|definitely|surely|eventually|certainly|almost)\b)/g, 'i will '],
];
const spelled = (text) => SPELLING.reduce((s, [slip, word]) => s.replace(slip, word), text);

export function tidy(text) {
  return spelled(` ${text.toLowerCase()} `
    .replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-')).replace(/'ll\b/g, ' will')
    .replace(/\b(?:ur|youre|u r)\b/g, "you're").replace(/\bu\b/g, 'you').replace(/\bim\b/g, "i'm").replace(/\btheres\b/g, "there's")
    .replace(/\b(do|does|did|is|are|wo|ca|have|has|was|should)nt\b/g, "$1n't")
    .replace(/\s+/g, ' ')
    .replace(new RegExp(`\\b(${Object.keys(TENS).join('|')})[- ](${Object.keys(SMALL).slice(1, 10).join('|')})\\b`, 'g'), (_, t, o) => TENS[t] + SMALL[o])
    .replace(new RegExp(`\\b(${Object.keys(TENS).join('|')})\\b`, 'g'), (t) => TENS[t])
    .replace(new RegExp(`\\b(${Object.keys(SMALL).join('|')})\\b`, 'g'), (o) => SMALL[o])
    .replace(/\b(?:a|1) hundred\b/g, '100').replace(/\b(?:a|1) thousand\b/g, '1000').replace(/\b(\d+) thousand\b/g, '$1000')
    .replace(/(\d),(\d{3})\b/g, '$1$2')
    .replace(/\s*(?:per ?cent|percent|pct)\b/g, '%').replace(/(\d)\s+%/g, '$1%')
    .replace(/\b(\d+)(?: times)? (?:out of|of every|in every|in each) (?:every )?(\d+)\b/g, '$1 in $2')
    .replace(/\b(\d+) times? in (\d+)\b(?! (?:tries|times|goes|days))/g, '$1 in $2')
    .replace(/\b(\d+)\/(\d+)\b/g, '$1 in $2')
    .replace(/\b(\d+) (fifth|sixth|tenth)s\b/g, (_, n, d) => `${n} in ${{ fifth: 5, sixth: 6, tenth: 10 }[d]}`)
    .replace(/\b(?:a|1) million\b/g, '1000000')
    .replace(/\b50 ?[-: ] ?50\b|\b50 in 50\b|\bfifty fifty\b/g, '50-50')
    .replace(/\b(?:coin[- ](?:flip|toss)) (?:chance|odds)\b/g, '50-50')
    .replace(/\b(it's|is|be|still|always|like|basically|just|about|for|to|than) an? (?:fair )?coin[- ](?:flip|toss)\b/g, '$1 50-50')
    .replace(/\btps?\b/g, 'true positives').replace(/\bfps?\b/g, 'false positives')
    .replace(INSTEAD, '$1');
}

export const NUMBER = '\\d+ in \\d+|\\d+(?:\\.\\d+)?%|half|a third|2 thirds|a quarter|50-50';
// "65%, not 100%" says 65%.
const INSTEAD = new RegExp(`(?<![\\w.%])(${NUMBER}),? (?:and )?not (?:a |an |just )?(?:${NUMBER})(?![\\w%])`, 'g');
const WORDS = { half: '1/2', '50-50': '1/2', 'a third': '1/3', '2 thirds': '2/3', 'a quarter': '1/4' };
const value = (s) => F(WORDS[s] ?? s);

// A sentence with pieces taken out as they are understood, so that the same
// number is never read twice.
export class Sentence {
  constructor(text) { this.text = this.whole = tidy(text); }
  has(re) { return re.test(this.text); }
  take(re) {
    const m = re.exec(this.text);
    if (m) this.text = `${this.text.slice(0, m.index)} # ${this.text.slice(m.index + m[0].length)}`;
    return m;
  }
  takeNumber(...patterns) {
    for (const p of patterns) {
      // A plain \b doesn't work next to a % sign, so numbers bring their own edges.
      const before = this.text, m = this.take(new RegExp(p.replace(/\\b(?=NUM)/g, '(?<![\\w.%])').replace(/NUM(?:\\b)?/g, `(${NUMBER})(?![\\w%])`)));
      if (!m) continue;
      const number = m.slice(1).find((g) => g && new RegExp(`^(?:${NUMBER})$`).test(g));
      this.lead = before.slice(0, m.index + m[0].indexOf(number));
      return value(number);
    }
    return null;
  }
  // The number just taken, as a claim: "more than 50%" isn't "50%".
  claims(v, turned = false) {
    const bound = /\b(more than|over|above|greater than|higher than|better than|bigger than|larger than|at least|no less than|no fewer than|a minimum of|less than|fewer than|smaller than|under|below|lower than|worse than|at most|no more than|up to|a maximum of)(?: a| an| about| around| only)? $/.exec(this.lead)?.[1];
    if (!bound) return `equals ${v}`;
    const up = /^(?:more|over|above|greater|higher|better|bigger|larger|at least|no less|no fewer|a min)/.test(bound) !== turned, strict = !/^(?:at|no|a|up)\b/.test(bound);
    return `${strict ? (up ? 'more than' : 'less than') : (up ? 'at least' : 'at most')} ${v}`;
  }
}
export const isChance = (v) => v && !v.lt(F(0)) && !v.gt(ONE);

// ---------------------------------------------------------------- how sure the sentence sounds

const CERTAIN = /\b(definitely|certainly|surely|obviously|without (?:a )?doubt|proves|(?:is|'s|means|as) (?:good )?proof|for (?:sure|certain)|guarantee[sd]?|undoubtedly|no doubt|100%|always|have to|has to|must|can't be wrong|cannot be wrong|never wrong|can't miss|will (?:get|win|hit|land|come|have|do)|bound to|(?:is|be|are|'s|makes? it) certain|sure to|a sure (?:thing|win|bet)|(?:you|i|they) (?:do )?have (?:it|the disease)(?= [.!,#]| $|[.!]))\b/;
export const ALMOST = /\b((?:almost|nearly|virtually|practically|basically|pretty much|as good as) (?:certain(?:ly)?|definitely|always|never|sure|guarantee[sd]?|a guarantee|proof|a certainty|a sure thing|has it|have it|surely|all|every(?:one|body)?)|(?:very|highly|extremely|really) likely|almost surely|hardly ever wrong|rarely wrong|can be trusted|very sure|pretty sure)\b/;
export const LIKELY = /\b(probably|likely|likelier|(?<!\b(?:the|my|your|our) )(?:chances|odds) are|good chance|usually|mostly|most of the time|more often than not|better than even)\b/;
const UNLIKELY = /\b(unlikely|improbable|probably (?:not|don't|doesn't|fine|healthy|wrong|a false)|(?:more likely|likely) (?:to be )?(?:wrong|false|healthy|fine|not|a false)|most(?:ly)? (?:of the )?(?:positives|positive (?:results|tests))? ?(?:are )?(?:false|wrong)|rarely|surprising|a coincidence|very small|tiny|slim|low chance|(?:means?|says?|tells you|worth) (?:very |so |too )?(?:little|nothing|not much)|(?:doesn't|does not) (?:mean|say|tell you) (?:very |that |too )?much)\b/;
export const DENIED = /\b(?:doesn't|does not|don't|do not|isn't|is not|not) (?:necessarily |automatically |really |actually )?(?:mean|equal|the same|being|imply|tell|prove|guarantee|make)\b(?! (?:you )?(?:very |that |too )?much)/;

export const said = {
  certain: 'I read that as “it’s certain”.',
  almost: 'I read that as at least 95%.',
  likely: 'I read that as more than half.',
  unlikely: 'I read that as less than half.',
};
// "About as likely as not" words turned into a claim about the thing asked.
export function soundsLike(s) {
  if (s.has(UNLIKELY)) return { claim: 'less than 1/2', flip: 'more than 1/2', note: said.unlikely };
  if (s.has(ALMOST)) return { claim: 'at least 95%', flip: 'at most 5%', note: said.almost };
  if (s.has(CERTAIN) && !s.has(/\b(?:not|never|isn't|aren't) (?:always|definitely|certain|certainly|guaranteed|100%)/)) return { claim: 'equals 1', flip: 'equals 0', note: said.certain };
  if (s.has(LIKELY)) return { claim: 'more than 1/2', flip: 'less than 1/2', note: said.likely };
  return null;
}
// A typed number is an example only when the rule itself mentions it ("90% means
// 90%"). When the claim is a fixed number or a degree of certainty, the rule is
// about that number, or about it and everything stronger.
export function literal(claim, typed, frame, names, ends) {
  for (const n of names) {
    if (typed[n] == null || frame[n]) continue;
    if (/^equals/.test(claim)) frame[n] = [typed[n], typed[n]];
    else if (/^(?:more than|at least)/.test(claim)) frame[n] = [typed[n], ends[1]];
    else if (/^(?:less than|at most)/.test(claim)) frame[n] = [ends[0], typed[n]];
  }
}
export const DOES_NOT_MATTER = /\b(?:doesn't|does not|don't|do not|didn't|shouldn't|won't) (?:really |actually |even )?(?:matter|change|affect|make (?:a|any) difference|come into it)|\birrelevant\b|\bmakes? no difference\b|\bis (?:the )?same (?:for|whether|no matter|however|regardless)/;
const example = (n, more) => `I read ${n} as an example, so ${more}.`;

// ---------------------------------------------------------------- medical tests

const TESTING = /\b(tests?|tested|testing|screening|screen|scan|swab|kit|mammograms?|diagnos\w+)\b/;
const TEST_WORDS = /\b(positives?|negatives?|accura\w+|reliab\w+|correct\w*|catch\w*|detect\w*|false alarms?|disease|sick|ill|infect\w*|wrong|right)\b/;
export const HEALTHY = /\b(false(?: alarm| positive)?s?|wrong|mistaken|a mistake|healthy|fine|safe|clear|(?:don't|doesn't|do not|does not|not) (?:actually )?(?:have|having)|not (?:sick|ill|infected)|disease[- ]free)\b/;

// A bare "a positive means you have it", with nothing to soften it.
const WHO = "(?:you|i|they|we|he|she|someone|the \\w+)", LEADS = `\\bpositives?\\b(?:[^]*?(?:\\bmeans?(?: that)?|,|\\bthen|\\bso|=|:|\\bis|\\bit's|\\bmust be|\\bhas to be)|(?= (?:${WHO}|it|there)\\b)) `;
const DISEASE = '(?:the disease|covid|corona\\w*|cancer|hiv|(?:the )?flu|an? infection)\\b';
const MEANS = new RegExp(`${LEADS}(?:(?:${WHO}|it|there)(?:'re|'m|'s| are| am| is| was| were| must be| must have been)? )?(?:actually |really |got |a )?(?:(?:sick|ill|infected)\\b|${DISEASE})|${LEADS}${WHO}(?:'ve got| have| has| got| must have| do have| have got)(?: actually| really| definitely)? (?:it\\b|${DISEASE})`);
const MEANS_BACK = /\b(?:you|i|they|we|he|she|someone)(?:'re|'m|'s|'ve got| are| am| is| has| have| must have| must be)? (?:sick|ill|infected|have it|got it|it|the disease)\b[^.#]*\b(?:if|when|whenever|once)\b[^.#]*\bpositive\b/;
const MEANS_NOT = /\bnegatives?\b[^]*?\b(?:don't|doesn't|do not|does not|not|aren't|isn't|healthy|fine|safe|clear)\b/;

export function readTest(s, place = 'test') {
  const notes = [];
  const typed = {}, frame = {};
  const negative = s.has(/\bnegatives?\b/) && !s.has(/\bfalse negatives?\b/) && !s.has(/\bpositives?\b/);
  const twice = s.has(/\b(twice|2 (?:positives?|tests?)|both tests|2 (?:separate |different |independent )?tests|(?:second|2nd) (?:positive|test)|again|2 times|in a row)\b/);
  if (place !== 'test' && (negative || twice)) return { about: place };
  if (negative && twice) return { about: 'negative' };
  const story = place !== 'test' ? place : negative ? 'negative' : twice ? 'twice' : 'test';
  if (s.has(/\bthe more (?:tests?|people(?! (?:who )?(?:have|has|are|with|carry|use|cheat))|times|often|you (?:test|get tested))\b|\bfalse negatives?\b/)) return { about: story };
  const done = (claim, extra = {}) => {
    if (!/right|prev/.test(claim)) literal(claim, typed, frame, ['right', 'alarm'], ['0', '1']);
    return { found: { story, claim, typed, frame, notes, ...extra } };
  };

  const SAME = '[^=]*(?:=|\\bequals?\\b|\\bis the same as\\b)[^=]*', GIVEN = '[^=]*(?:\\||\\bgiven\\b|\\bif\\b)[^=]*';
  if (s.has(new RegExp(`\\b(?:sick|ill|disease)\\b${GIVEN}\\bpositive\\b${SAME}\\bpositive\\b${GIVEN}\\b(?:sick|ill|disease)\\b`))) return done('equals right', { reading: 'catches' });

  // Rules about how the answer moves come first: they mention "common" and
  // "rare" as directions, not as conditions.
  const rare = s.has(/\brarer\b|\bless common\b|\bmore rare\b/), common = s.has(/\bcommoner\b|\bmore (?:common|widespread|people have)\b/);
  const mistakes = /\bthan (?:the )?(?:test(?:'s)?|its|their|it) ?(?:is |own |gets |makes )?(?:mistakes?|errors?|error rate|wrong|false alarms?|false positives?|failure rate)|\bthan (?:the )?(?:rate of |number of )?(?:mistakes|errors|false alarms|false positives|the error rate)/;
  const ERRORS = '(?:the |its )?(?:test(?:\'s)? )?(?:mistakes?|errors?|error rate|failure rate|false alarms?|false positives?)';
  const level = s.has(new RegExp(`\\b(?:exactly |just |about )?as (?:common|rare|often|many|likely)\\b[^,]*\\bas ${ERRORS}|\\b(?:equals?|the same as|equal to) ${ERRORS}`));
  const below = s.has(new RegExp(`\\b(?:below|under|lower than|less than|smaller than) ${ERRORS}`)), above = s.has(new RegExp(`\\b(?:above|over|higher than|bigger than|greater than) ${ERRORS}`));
  if (s.has(mistakes) || level || below || above) {
    const sound = soundsLike(s) ?? (s.has(/\b(?:under|below|less than) (?:50%|half)/) ? { claim: 'less than 1/2', flip: 'less than 1/2' } : s.has(/\b(?:over|above|more than) (?:50%|half)/) ? { claim: 'more than 1/2', flip: 'more than 1/2' } : null);
    const rarer = below || s.has(/\brarer\b|\bless common\b|\bless often\b|\bfewer\b/), commoner = above || s.has(/\bcommoner\b|\bmore common\b|\bmore often\b/);
    const subject = place === 'test' ? 'the disease is' : DETECTORS[place].rarer, tool = place === 'test' ? 'test' : DETECTORS[place].tool;
    if (level && !s.has(mistakes)) {
      return s.has(/\b50-50\b|\b50%|\bhalf\b|\b1 in 2\b|\bcoin (?:flip|toss)\b|\beven\b/) ? done('equals 1/2', { when: 'prev == 1 - right', whenWords: `${subject} exactly as common as the ${tool}’s mistakes` }) : { about: story };
    }
    if (rarer !== commoner) {
      const when = rarer ? 'prev < 1 - right' : 'prev > 1 - right';
      const flips = s.has(HEALTHY) && !s.has(UNLIKELY);
      const claim = s.has(/\bprobably (?:wrong|false|not|healthy)|more likely (?:wrong|false)|\bmore likely to be (?:wrong|false|healthy)\b/) ? 'less than 1/2' : sound ? (flips ? sound.flip : sound.claim) : null;
      if (claim) return done(claim, { when, whenWords: `${subject} ${rarer ? 'rarer' : 'more common'} than the ${tool}’s mistakes` });
    }
  }
  const direction = /\bthe (rarer|less common|more rare|lower (?:the|its) (?:prevalence|base rate)|commoner|more common|more widespread|more people have|higher (?:the|its) (?:prevalence|base rate))\b.*?\bthe (less|lower|smaller|weaker|fewer|worse|more|higher|bigger|stronger|likelier|better|greater|surer)\b/.exec(s.text);
  const falling = /^(?:less|lower|smaller|weaker|fewer|worse)$/;
  let down = null;
  if (direction) {
    // "The more of them are wrong" runs the other way from "the more it means".
    const wrongs = HEALTHY.test(s.text.slice(direction.index + direction[0].length));
    down = (falling.test(direction[2]) !== wrongs) === /^(?:rarer|less common|more rare|lower)/.test(direction[1]) ? 'rises' : 'falls';
  }
  else if (rare !== common && s.has(/\bwhen\b|\bif\b|\bas\b|\bfor\b/)) {
    if (s.has(/\bmeans? less\b|\bless (?:likely|reliable|trustworthy)\b|\bgoes down\b|\bdrops?\b/)) down = rare ? 'rises' : 'falls';
    else if (s.has(/\bmeans? more\b|\bmore (?:likely|reliable|trustworthy)\b|\bgoes up\b/)) down = rare ? 'falls' : 'rises';
  }
  const whenIt = /\bmeans? (?:much |a lot |far )?(more|less)\b(?! than)[^]*\b(?:if|when|for|with|where)\b[^]*\b(common|rare)\b/.exec(s.text);
  if (whenIt) down = (whenIt[1] === 'more') === (whenIt[2] === 'common') ? 'rises' : 'falls';
  // "Lower when the disease is rare", "more people being sick makes it mean more".
  if (!down && !s.has(/\bmore likely (?:to be )?\w+ than\b|\b(?:needs?|has|have|should|must|ought) (?:to )?be\b/)) {
    const PEOPLE = '(?:people|students|patients|payments|emails|days|parts|of them)', few = new RegExp(`\\brare(?:r)?\\b|\\bless common\\b|\\b(?:few|fewer|less|not many) ${PEOPLE}(?: \\w+){0,2} (?:sick|ill|infected|have|has)\\b`, 'g');
    const many = new RegExp(`\\b(?:more )?(?:common|widespread)\\b|\\bcommoner\\b|\\b(?:more|many|lots of|a lot of|most) ${PEOPLE}(?: \\w+){0,2} (?:sick|ill|infected|have|has)\\b`, 'g');
    const rarely = few.test(s.text), often = many.test(s.text), rest = s.text.replace(few, ' ').replace(many, ' ');
    const up = /\b(?:more|higher|better|greater|stronger|bigger)\b(?! than)/.test(rest), low = /\b(?:less|lower|smaller|weaker|worse)\b(?! than)/.test(rest);
    if (rarely !== often && up !== low && !new RegExp(NUMBER).test(rest)) down = (up !== HEALTHY.test(rest)) === often ? 'rises' : 'falls';
  }
  if (down) return done(`${down} with prev`);
  if (s.has(/\bthe (?:better|more (?:accurate|reliable))\b[^.]*\btest\b[^.]*\bthe (?:more|higher|better|surer)\b/)) return done('rises with right');
  const rarity = /\b(?:how (?:common|rare|many people|widespread)|prevalence|base rate|rarity|how often (?:people|it))\b/;
  if (s.has(rarity) && s.has(DOES_NOT_MATTER) && !s.has(new RegExp(`(?:${NUMBER}).*(?:${NUMBER})`))) return done('same for every prev');
  if (s.has(/\b(?:depends?|depending|varies|changes) (?:up)?(?:on|with)?\b/) && s.has(rarity)) {
    return done(s.has(/\b(?:doesn't|does not|don't|do not|never) (?:really |actually )?(?:depend|vary|change)\b/) ? 'same for every prev' : 'changes with prev');
  }

  const OVER = '(?:divided? (?:it |that |them )?by|out of|over|as a share of|as a fraction of|compared (?:to|with)|/|÷)';
  const shares = new RegExp(`(?:\\bdivide\\b[^]*\\bby\\b|(?<!\\bfalse positives? )${OVER})[^]*\\b(?:all|every(?:one|body)?|anyone|total|both|true positives?|false positives?)\\b[^]*\\bpositives?\\b`);
  const real = '(?:real|true|sick|right|correct|ill|infected)';
  if (s.has(new RegExp(`\\b${real}(?: (?:and|&|who|that|people|who are|testing|test|tested))* positives? ${OVER} (?:the |all )?(?:total )?positives?\\b`))) return done('equals prev * right / (prev * right + (1 - prev) * (1 - right))', { counts: true });
  if (s.has(new RegExp(`\\b(?:share|fraction|proportion|percentage|number|how many)(?: of)?(?: the| all| those)? positives? (?:that |who |which )?(?:are |is )?(?:actually |really )?${real}\\b`)) && !new RegExp(NUMBER).test(s.text)) return done('equals prev * right / (prev * right + (1 - prev) * (1 - right))', { counts: true });
  if (s.has(shares) && s.has(/\b(?:sick|true|real|ill|infected|have it|have the disease|right)\b/) && !s.has(/^ ?(?:the )?(?:number of |count )?false\b/)) {
    return done('equals prev * right / (prev * right + (1 - prev) * (1 - right))', { counts: true });
  }
  if (s.has(/\b(?:multiply|multiplied|times|product)\b/) && s.has(rarity)) return done('equals prev * right');

  if (s.has(DENIED)) return { about: story, denied: true };
  if (!s.has(/=|\bequals?\b|\bsame\b/) && s.has(/\bchance of (?:a |getting a |testing )?positive\b[^]*\b(?:if|when|given)\b[^]*\bsick\b/)) return { about: story, why: 'True, and that’s about the test. What does a positive mean for the person who got one?' };
  if (s.has(/\babout the (?:test|tool)\b/)) return { about: story, why: 'Right, that number is about the test. So what does a positive mean for the person who got one?' };
  if (s.has(/\b(?:positives?|negatives?)\b/) && s.has(/\b(?:isn't|aren't|is not|are not|not|no|never) (?:a |an )?(?:guarantee|proof|certain|certainty|definite)\b/) && !s.has(LIKELY)) {
    notes.push('I read that as less than 100%.');
    return done('less than 1');
  }
  if (s.has(/\bfor (?:the |those |the ones )?(?:people |patients )?(?:who |that )?(?:are |is )?(?:actually |really |already )?(?:sick|ill|infected)\b/)) return { about: story }; // how often it's right for the sick
  if (s.has(/\b(?:have to|need to|must|should|forgot|remember) (?:to )?(?:count|include|look at|consider|add|think about)\b/)) return { about: story };
  // "Flags most honest students" is about the honest ones, not about the flagged.
  if (s.has(/\bpositive (?:most|all|many|some|half|every|lots of|nearly all|almost all) (?:of the )?(?:healthy|innocent)\b/)) return { about: story };

  if (s.has(/\bpositives?\b/) && s.has(/\b(?:can|could|might|may) (?:still |also |sometimes |easily |always )?(?:be|turn out) (?:wrong|false|mistaken|healthy|a (?:false alarm|mistake|false positive))\b(?! (?:more|most))/)) {
    notes.push('I read that as less than 100%.');
    return done('less than 1');
  }

  // "It raises my chance" is true and names no amount.
  if (s.has(/\b(?:increases?|raises?|boosts?|improves?|ups)\b[^.]*\b(?:chances?|odds|probability|risk|likelihood)\b/) && !new RegExp(NUMBER).test(s.text)) return { about: story };

  // Numbers, each read once: how common, then how accurate, then the claim.
  const who = '(?:people|patients|the population|everyone|every(?:body)?|them|us|adults|women|men|children|students|payments|transactions|emails|messages|parts|items|essays|days|drivers|athletes|passengers|(?:the |my |our )?class|those (?:tested|taking it))';
  const prev = s.takeNumber(
    `\\bNUM(?: of)?(?: the| all)? ?${who}?(?: (?:tested|on the ward|taking (?:it|the test)))? (?:actually |really )?(?:have|has|had|are (?:sick|infected|ill)|is (?:sick|infected)|carry|carries|catch|get|got)\\b(?! (?:a )?\\d)`,
    `\\bNUM(?: of)?(?: the| all| my| your)? ?${who} sick\\b`,
    '(?<=\\b(?:if|when|where|since|only)(?: only| just| about| around)? )NUM(?= sick\\b)',
    '\\bsick (?:on |in )?(?:about |only )?NUM(?: of)?(?: the| all)? days\\b',
    '\\b(?:affects?|hits|infects|found in|carried by|prevalence(?: (?:of|is))?|base rate(?: (?:of|is))?)(?: only| about| just| around)? NUM',
    '\\b(\\d+ in \\d+) (?:disease|illness|condition|infection|rarity)',
  );
  const everyone = !prev && s.take(/\b(?:everyone|everybody|all (?:of )?(?:the |my |our )?(?:people|students|class)) (?:is |are |has |have )?(?:sick|ill|infected|it|the disease)\b/);
  if (everyone) { typed.prev = '1'; frame.prev = ['1', '1']; }
  if (!prev && s.take(/\bmore (?:people |of them |students )?(?:are )?(?:healthy|fine) than (?:are )?(?:sick|ill|infected)\b/)) { frame.prev = ['1/10000', '49/100']; notes.push('I read that as fewer than half having it.'); }
  const nobody = !prev && !everyone && s.take(/\b(?:nobody|no ?one) (?:actually |really )?(?:(?:has|have|gets)(?: it| the disease)?|(?:is |are )?(?:sick|ill|infected))\b/);
  if (nobody) { typed.prev = '0'; frame.prev = ['0', '0']; }
  if (prev) {
    const bound = s.claims('it');
    typed.prev = String(prev);
    // "Fewer than half" leaves out half itself.
    const edge = { 'less than': prev.times(F('99/100')), 'more than': prev.times(F('101/100')) }[bound.replace(/ it$/, '')] ?? prev;
    frame.prev = [/^(?:less|at most)/.test(bound) ? '1/10000' : String(edge), /^(?:more|at least)/.test(bound) ? '9/10' : String(edge)];
    if (!edge.equals(prev)) delete typed.prev;
  }
  const alarm = s.take(/\b(?:never (?:gives?|has|makes?|raises?|produces?|had)(?: any| a)?|no|0|without(?: any)?) false (?:positives?|alarms?)\b/) ? F(0) : s.takeNumber('\\bso do (?:about )?NUM (?:of )?(?:the )?healthy(?: people| students| patients)?', '\\bNUM(?: chance of(?: a)?| of)? ?false (?:positive|alarm)s?(?: rate)?', '\\bfalse (?:positive|alarm)s?(?: rate)?(?: (?:of|is|are|happen))? ?(?:about |only )?NUM', '\\bflags NUM of healthy');
  const ILL = '(?:(?:sick|ill|infected)(?: (?:people|patients|students|ones|person))?|(?:people|patients|women|men|those|anyone) (?:with|who have) (?:the )?\\w+)', GOES = '(?:(?:get|gets|are|is|will|test|tests|come back|come up)(?: be| test)? )?positive';
  const catches = s.take(new RegExp(`\\bnever misses(?: (?:a|any|1))?(?: (?:case|person|sick \\w+))?|\\b(?:catches|detects|finds) (?:every ?|all ?)(?:one|body|thing)?(?: (?:the )?${ILL})?\\b|\\b(?:all|every(?:one)?)(?: the| who is| who are)? ${ILL} ${GOES}\\b`)) ? ONE : s.takeNumber(`\\bNUM(?: of)? (?:the |all )?${ILL} ${GOES}\\b`, '\\b(?:right|correct) for NUM (?:of )?(?:the )?sick(?: people)?\\b', '\\b(?:catches|detects|finds|picks up|spots)(?: about| up to)? NUM', '\\bNUM sensitiv\\w+', '\\bp\\(positive ?\\| ?(?:sick|disease)\\) ?(?:is|=|of)? ?NUM', '\\bsensitivity(?: (?:of|is))? NUM');
  const spared = s.takeNumber('\\b(?:and|right for|correct for)(?: for)? NUM (?:of )?(?:the )?healthy(?: people)?\\b', '\\bNUM specific(?:ity)?\\b', '\\bspecificity(?: (?:of|is))? NUM');
  // "Wrong 10% of the time" says how often it's right, if the claim has a number of its own.
  const off = !catches && new RegExp(`(?:${NUMBER})(?![\\w%])[^]*\\b(?:${NUMBER})`).test(s.text) ? s.takeNumber(
    '(?<!positive )\\btests?(?: (?:is|are|gets? it|will be|can be))?(?: only| about)? (?:wrong|mistaken|incorrect)(?: about| only| in)? NUM(?: of (?:the time|cases|tests))?',
    '\\b(?:error|failure) rate(?: (?:of|is))? NUM', '\\bNUM (?:error|failure) rate',
  ) : null;
  const right = s.take(/\b(?:has|have|had)? ?never (?:once )?been wrong\b/) ? ONE : off ? ONE.minus(off) : catches ?? s.takeNumber(
    '\\bNUM[ -]*(?:accura\\w+|reliab\\w+|right|correct\\w*|effective|precise)\\b',
    '(?<!\\bpositives? (?:result |test |tests )?(?:is|are|will be|was|would be)(?: only| just| actually| still)? )\\b(?:accura\\w+|reliab\\w+|right|correct\\w*|works)\\b[^#.,;]{0,14}?\\bNUM(?!(?: of the time)? when (?:it |they )?(?:is |are |says? |comes? (?:back|up) )?positive)(?: of the time)?',
    '\\bNUM (?:tests?|screenings?|kits?|scans?)\\b',
  );
  if (right) typed.right = String(right);
  // "...so it's wrong 1 time in 10" says the same thing twice.
  const wrongs = right && new RegExp(`\\b(?:wrong|mistaken|incorrect|off|mistakes?|errors?)(?: about| only| in)? (${NUMBER})(?: of the time)?(?![\\w%])`).exec(s.text);
  if (wrongs && value(wrongs[1]).equals(ONE.minus(right)) && new RegExp(`(?:${NUMBER})(?![\\w%])`).test(s.text.replace(wrongs[0], ''))) s.text = s.text.replace(wrongs[0], ' # ');
  const slip = alarm ?? (spared ? ONE.minus(spared) : null);
  let reading = null;
  // "It catches 99%" leaves open how often it goes off for nothing.
  if (slip ? !(catches && ONE.minus(catches).equals(slip)) : catches) reading = 'catches';
  if (reading && slip) typed.alarm = String(slip);

  // Conditions such as "as long as it's common" narrow what is claimed.
  if (!prev && !frame.prev) {
    const bare = s.text.replace(/\bhow (?:common|rare)\b|\bcommon (?:the|it)\b/g, ' ');
    if (/\b(?:half|50%|1 in 2)\b[^.#]{0,24}\b(?:people|patients|everyone|population|ward|them|tested)\b|\b(?:exactly|about|only) half\b/.test(bare) && (right || !new RegExp(NUMBER).test(bare.replace(/\bhalf\b/, '')))) {
      s.take(/\b(?:half|50%|1 in 2)\b/);
      frame.prev = ['1/2', '1/2'];
    } else if (/\b(?:isn't|is not|not) (?:too |very |that |so |super |extremely |really )?rare\b|\b(?:unless|except (?:if|when|for))\b[^.]*\brare\b/.test(bare)) { frame.prev = ['1/50', '9/10']; notes.push('I read “not rare” as 1 in 50 or more.'); }
    else if (/\b(?:few|not many|hardly any|very few) (?:people|students|of them|patients|payments|emails|days|parts)\b|\b(?:hardly|barely|scarcely) any(?:one|body)?\b|\b(?:almost|nearly|virtually) (?:no ?(?:one|body)|nobody|no (?:people|students))\b/.test(bare)) { frame.prev = ['1/1000', '1/100']; notes.push('I read “few” as 1 in 100 or fewer.'); }
    else if (/\bcommon\b|\b(?:people|patients|those|someone|anyone) (?:who |that )?(?:are |is )?(?:already )?likely to (?:be (?:sick|ill|infected)|have it)\b|\bhigh[- ]risk\b|\b(?:many|lots of|a lot of|most) (?:people|students|patients) (?:have|are|has|use|sick)\b/.test(bare)) { frame.prev = ['1/5', '9/10']; notes.push('I read “common” as 1 in 5 or more.'); }
    else if (/\brare\b/.test(bare)) { frame.prev = ['1/1000', '1/100']; notes.push('I read “rare” as 1 in 100 or fewer.'); }
  }
  if (!right && s.has(/\b(?:very|really|highly|extremely|super) (?:accurate|good|reliable)\b/)) { frame.right = ['99%', '99.9%']; notes.push('I read “very accurate” as 99% or better.'); }
  else if (!right && s.has(/\b(?:accurate|good|reliable) (?:test|screening)\b/)) { frame.right = ['90%', '99.9%']; notes.push('I read “good test” as 90% or better.'); }

  // What is claimed: a number, the accuracy itself, or a degree of certainty.
  const aboutHealthy = s.has(HEALTHY);
  const flip = negative ? !s.has(/\b(?:healthy|fine|safe|clear|not (?:sick|ill|infected)|(?:don't|doesn't|not) have|disease[- ]free|right|correct|trust)\b/) : aboutHealthy && !s.has(/\b(?:chance|likely|sure|certain|probability) (?:of being |to be |that (?:you|i) (?:are|'re) |of having |to have )?(?:sick|ill|infected|having it|have it)\b/);
  // "It catches 90% of them" says what the test does, not what a positive means.
  if (catches && !s.has(/\bpositives?\b/)) return { about: story };
  const number = s.takeNumber('\\bNUM[ -]*(?:likely|chance|probab\\w*|sure|certain\\w*|odds|risk|confident)', '\\b(?:chance|probability|likelihood|odds|risk)[^#]{0,40}?\\bNUM', '(?<=\\b(?:then|so|means?)\\b[^#]{0,30})\\bNUM', '\\bNUM\\b');
  const ruleReading = reading ? { reading } : {};
  if (isChance(number) && s.has(/\b(?:positives?|negatives?|results?|sick\w*|ill|infect\w*|disease|illness|condition|healthy|cancer|covid|corona\w*|hiv|flu|pregnant|(?:have|has|having|got) (?:it|the)|says?|accuracy|wrong|mistaken)\b/)) {
    const v = flip ? ONE.minus(number) : number;
    if (right && v.equals(right)) {
      notes.push(example(`${percentText(right)} accurate`, right.equals(F('99%')) ? '90% accurate would mean 90%' : '99% accurate would mean 99%'));
      return done(s.claims('right', flip), ruleReading);
    }
    if (twice && right && v.equals(ONE.minus(ONE.minus(right).times(ONE.minus(right))))) return done('equals 1 - (1 - right) * (1 - right)');
    return done(s.claims(v, flip), ruleReading);
  }
  const same = /\b(?:equals?|equal to|same (?:as|number)|is|gives|tells|matches|as often as|just|means)\b[^#]{0,40}\b(?:accuracy|hit rate|reliability|sensitivity|how (?:good|accurate|often))\b|\bas (?:accurate|reliable|good) as the test\b|\b(?:accuracy|hit rate|reliability|sensitivity)\b[^#]{0,40}\b(?:equals?|is|tells|gives|means|same)\b[^#]{0,40}\b(?:chance|probability|likely|likelihood|odds|sure)\b|\bas (?:likely|sure) as the test is\b/;
  if (s.has(same) && !flip) return done('equals right', ruleReading);
  if (s.has(/\b(?:most|the majority|more than half) (?:of )?(?!of the time)/) && s.has(/\bpositives?\b/)) return done(flip ? 'less than 1/2' : 'more than 1/2', ruleReading);
  if (s.has(/\bmore likely\b/) && !s.has(/\bmore likely (?:than not|(?:to (?:be|have) )?(?:\w+ ){1,3}than|(?:to be )?(?:a )?(?:wrong|false|healthy|sick|ill|fine))\b/)) return { about: story };
  const sound = soundsLike(s);
  if (sound && s.has(/\b(?:positives?|negatives?|result|wrong)\b/)) {
    // "Never wrong" and "almost never wrong" are about the test being right.
    const wrongness = s.has(/\balways (?:right|correct|true)\b/) || s.has(/\b(?:never|hardly ever|rarely|almost never|basically never|can't|cannot) (?:be |gets? it |really |ever )?wrong\b/);
    const healthySense = flip && !wrongness && !s.has(UNLIKELY);
    if (!wrongness || !s.has(/\brarely wrong\b/)) notes.push(sound.note);
    if (wrongness) return done(s.has(/\b(?:almost|basically|hardly|rarely)\b/) ? 'at least 95%' : 'equals 1', ruleReading);
    return done(healthySense ? sound.flip : sound.claim, ruleReading);
  }
  if (!negative && !flip && s.has(/\b(?:every|all|any)\b[^.]*\bpositives?\b[^.]*\b(?:is|are) (?:right|correct|true|real|sick)\b/)) { notes.push(said.certain); return done('equals 1', ruleReading); }
  if (!negative && flip && s.has(/\b(?:every|all|any)\b[^.]*\bpositives?\b[^.]*\b(?:is|are|means?)\b/) && !s.has(/\b(?:might|may|could|not|maybe|perhaps|sometimes)\b/)) { notes.push(said.certain); return done('equals 0', ruleReading); }
  if (!negative && !flip && (s.has(MEANS) || s.has(MEANS_BACK)) && !s.has(/\b(?:might|may|could|not|maybe|perhaps|depends?|sometimes)\b/)) { notes.push(said.certain); return done('equals 1', ruleReading); }
  if (negative && s.has(MEANS_NOT) && !s.has(/\b(?:might|may|could|maybe|perhaps|depends?|sometimes|still)\b/)) { notes.push(said.certain); return done('equals 1', ruleReading); }
  return { about: story };
}

// The same sentence, about a detector somewhere else.
export function hear(s, place) {
  const same = new Sentence('');
  same.text = DETECTORS[place].hear.reduce((text, [heard, meant]) => text.replace(heard, meant), s.text).replace(/\s+/g, ' ');
  return same;
}
function readDetector(s, place) {
  const same = hear(s, place);
  // "If it doesn't go off" is a different question, and this story can't ask it.
  if (same.has(/\b(?:doesn't|does not|didn't|did not|don't|do not|isn't|is not|wasn't|not|never|without) (?:being |getting |get |been )?positive\b/)) return { about: place };
  if (!same.has(/\bpositives?\b/)) return { about: place };
  const reading = readTest(same, place);
  s.text = same.text;
  return reading;
}
const percentText = (v) => `${Number((v.toNumber() * 100).toFixed(2))}%`;

// ---------------------------------------------------------------- repeated tries, streaks

export const TRY = '(?:tries|try|attempts?|times|pulls?|goes|rolls?|tickets?|spins?|shots?|hands?|bets?|plays?|chances|games|throws?|draws?|boxes|packs|kills?|runs?|encounters?|openings?|chests?|loops?)';
const DUE = /\b(due|overdue|about to|bet on|must be (?:next|\w+ next)|(?:is|has to be|will be|should be) next|bound to|has to come|have to come|must come|more likely|likelier|(?:better|higher|bigger) (?:chance|odds)|sooner or later|turn (?:has|is|will)|should come|will come)\b/;

// "10 colleges with a 10% chance each", "a 1% chance per launch, 100 launches".
const EACH = new RegExp(`\\b(\\d+) ([a-z]+s|people|children) (?:with|at|(?:that )?(?:each )?(?:have|has|get|gets)) +(?:only )?(?:a |an )? *(?:#|${NUMBER})`), PER = /\b(?:per|each|every) ([a-z]{3,}?)\b/;
function eachOfThem(s, notes) {
  const per = PER.exec(s.text)?.[1];
  const m = s.take(EACH) ?? (per && s.take(new RegExp(`\\b(\\d+) (${per}(?:e?s)?)\\b`)));
  if (m) notes.push(`I took the ${m[1]} ${m[2]} as ${m[1]} separate tries.`);
  return m;
}

// "Two coins give at least one head": a try that works half the time.
const COIN_HIT = /\b(?:coins?|flips?|toss\w*)\b[^]*(?:\bat least 1 (?:heads?|tails?)\b|\b(?:get|gets|getting|see|give|gives|have|has) (?:a|1) (?:heads?|tails?)\b(?! and))/;
function readTries(s) {
  const typed = {}, notes = [], frame = {};
  const face = /\b(?:a|an|1|another|the|any) [1-6]s?\b(?! in \d+(?! (?:rolls?|throws?|tries|goes|dice)))/;
  const coin = s.has(COIN_HIT);
  const rain = s.has(/\brain\w*\b/), dice = s.has(/\b(?:die|dice|rolls?)\b/) && s.has(face);
  const done = (claim) => {
    if (/n \* p/.test(claim)) notes.push('I read that as: the chances add up. So half as many tries would work half the time.');
    else { literal(claim, typed, frame, ['n'], ['1', '1000']); literal(claim, typed, frame, ['p'], ['0', '1']); }
    return { found: { story: rain ? 'rain' : 'tries', claim, typed, frame, notes } };
  };
  const misses = s.has(/\b(?:miss(?:ed|es)?|lost|loss(?:es)?|los(?:e|es|t|ing)|fail(?:ed|ing|ures?)?|without (?:a )?(?:win|hit|drop|winning)|dry spell|unlucky|bad luck|nothing|reject\w*|turned down|no (?:wins|hits|drops|[1-6]s|sixes)|(?:hasn't|haven't) (?:paid|won|hit|landed|come|rolled|got\w*|had|seen))\b/);
  if (s.has(new RegExp(`\\bthe more\\b[^]*\\bthe (?:more likely|likelier|better|higher|bigger)\\b[^]*\\bnext (?:1|${TRY})\\b`))) return { found: { story: 'due', claim: 'rises with length', typed: {}, notes } };
  if (misses && s.has(new RegExp(`${DUE.source}|\\b(?:next|chances?(?: of (?:a |the )?\\w+(?: it)?)? (?:go(?:es)?|is|are|gets?) (?:up|better|higher)|(?:chances?|odds)(?: of (?:a |the )?\\w+(?: it)?)? (?:increases?|improves?|rises?|grows?)|closer to (?:a |the |my )?(?:win\\w*|hit\\w*|drop|jackpot)|luck (?:(?:has|have|got|needs) to|must|will|should|is going to|is about to|'s going to) (?:change|turn|improve|come)|better)\\b`))) {
    if (s.has(DOES_NOT_MATTER) || s.has(/\b(?:same|no (?:better|more likely)|doesn't care|no memory)\b/)) return { found: { story: 'due', claim: 'same for every length', typed: {}, notes } };
    const p = s.takeNumber('\\bNUM\\b');
    if (isChance(p) && p.n) typed.p = String(p);
    return { found: { story: 'due', claim: 'rises with length', typed, notes } };
  }
  s.text = s.text.replace(/\btry(?:ing)?(?: it)? twice\b/, '2 tries').replace(/\btriples?\b/, '3 times');
  const fold = /\b(?:(twice|doubles?|double)|(\d+) times) (?:the |my |your |our )?(?:chances?|odds)\b|\b(?:(twice)|(\d+) times) as likely\b/.exec(s.text), folds = fold ? Number(fold[2] ?? fold[4] ?? 2) : null;
  if (!folds && s.has(/\b(?:as|equally|most|least) likely\b|\bdoubl(?:e|es|ed|ing) (?:the|my|your|our|their|its)\b|\bboth (?!days)|\btotals?\b|\bsums? of (?:the )?(?:2|3|dice|rolls)\b|\b(?:every|each|any) (?:number|side|face|outcome|result)\b|\b(?:fine|safe|ok|okay|never)\b/)) return { about: 'tries' };
  if (s.has(/\d% (?:effective|safe|reliable|protect\w+|secure)\b/)) return { about: 'tries' };
  // Two tickets in one draw can't both win, so there the chances really do add up.
  if (s.has(/\b(?:raffles?|lotter(?:y|ies)|lotto|draw)\b/) && s.has(/\btickets\b/)) return { about: 'tries', why: 'Tickets in the same draw are a different story: only one can win, so their chances really do add up. I can test separate tries, like one ticket in each of ten draws.' };
  if (s.has(DENIED) || s.has(/\b(?:not guaranteed|won't be guaranteed|never guaranteed|no guarantee|might not|may not|(?:isn't|aren't|not|never) (?:a |an )?(?:certain|sure|guaranteed|enough)|(?:don't|doesn't|do not) (?:just |simply )?add|on average)\b/)) return { about: 'tries', denied: true };
  if (s.has(/\bthe more (?:\w+ )?(?:you|i|we|they) (?:try|play|roll|pull|spin|buy|open|do it|go|enter|apply)\b.*\bthe (?:better|higher|bigger|greater|more likely|likelier)\b|\bmore (?:tries|attempts|tickets)\b.*\b(?:better|higher|more likely)\b/)) return done('rises with n');
  if (s.has(/\bthe (?:next|\d+(?:st|nd|rd|th))\b/) && s.has(/\b(?:i've|i have|already|after)\b/)) return { about: 'due' };
  if (dice) { s.take(face); s.take(/\b(?:it's |it is |with |at |has )?(?:a )?1 in 6\b(?: chance)?/); }
  if (rain) s.text = s.text.replace(/\b(?:every|each) day (?:this|next|for a|of the|all) week\b|\ball week\b|\bthis (?:whole )?week\b/, ' 7 times ').replace(/\b(?:both days|(?:on |this |the |next )?weekend|saturday and sunday)\b/, ' 2 times ').replace(/\b(\d+) days\b/, '$1 times');
  const someday = s.has(/\b(?:enough|eventually|sooner or later|keep (?:trying|playing|going)|in the end)\b/);
  const goal = s.has(/\b(?:takes?|needs?|requires?|wants?)\b/) ? s.takeNumber('\\bwants? (?:to have )?(?:a |an )?(?:about )?NUM(?: chance| shot)?', '\\b(?:to get to|to get up to|to reach|to have) (?:a |an )?(?:about )?NUM(?: chance)?', '\\bfor (?:a |an )?(?:about )?NUM chance') : null;
  // With two chances in the sentence, the one in the condition is the odds and
  // the other is the claim: "if the drop rate is 1%, 100 kills is a 63% chance".
  const several = (s.text.match(new RegExp(`(?<![\\w.%])(?:${NUMBER})(?![\\w%])`, 'g'))?.length ?? 0) > 1;
  if (coin) s.take(/\b(?:50-50|50%|half|1 in 2)(?: chance)?(?: (?:of|for) (?:heads?|tails?))?\b/);
  const p = dice ? F('1/6') : coin ? F('1/2') : s.takeNumber('\\bNUM(?=(?: chance)? (?:each|per \\w+|every (?:time|try|go)|a (?:go|try|pop|time))\\b)', '(?<=\\b\\d+ [a-z]+ (?:at|with) (?:a )?)NUM', '\\b(?<!(?:overall|total|combined) )(?:rate|odds)(?: \\w+){0,2}? (?:is|are|of|=|at)(?: only| just| about)? NUM',
    ...(several ? ['(?<=\\b(?:if|when|since|given that|say|suppose)\\b[^#,\\d]{0,45})\\bNUM'] : []), '\\b(?:has|have|with|is|at|a|an|of)? ?(\\d+ in \\d+|\\d+(?:\\.\\d+)?%)(?= (?:chance|odds|probability|shot|drop|win))', '\\b(\\d+ in \\d+)\\b', '\\b(\\d+(?:\\.\\d+)?%)');
  if (folds) s.text = s.text.replace(fold[0], ' # ');
  if (rain && p) s.takeNumber(`\\b(${String(p.times(F(100)))}%)`); // the same chance, said again for the second day
  const m = s.take(new RegExp(`\\b(\\d+) (?:more )?${dice ? '(?:dice|die|times|rolls?|throws?|tries|goes)' : coin ? '(?:coins?|flips?|toss(?:es)?|times|throws?|tries|goes)' : TRY}\\b`)) ?? s.take(/\b(?:try|tries|play|roll|pull|buy|spin|do|open|draw)\w*(?: it| them)? (\d+)\b/) ?? s.take(/\b(?:after|once every|in every|by (?:kill|try|pull|attempt|roll|spin|run|number|the)) (\d+)\b/) ?? eachOfThem(s, notes);
  const n = m ? F(m[1]) : null;
  if (!n && !someday) return { about: 'tries' };
  if (!n && !new RegExp(NUMBER).test(s.text)) { notes.push('I read that as: every extra try makes it more likely.'); if (p) typed.p = String(p); return done('rises with n'); }
  if (dice) notes.push('A win here is rolling the number you want.');
  if (coin) notes.push('A win here is the side you want.');
  // "A 90% chance of getting one in 21 tries" gives the claim, not the odds.
  if (isChance(goal) && n && !n.gt(F(1000))) { typed.n = String(n); if (p) typed.p = String(p); return done(s.claims(goal)); }
  const overall = p && n && !s.has(new RegExp(NUMBER)) && s.has(/\b(?:of (?:getting|seeing|hitting|winning|having)|to (?:get|have|see|hit)) (?:it|1|a|an|the|at least)\b/) && !s.has(CERTAIN);
  if (overall) { if (!n.gt(F(1000))) typed.n = String(n); return done(s.claims(p)); }
  if (p) typed.p = String(p);
  if (n && !n.gt(F(1000))) typed.n = String(n);
  else if (n) notes.push(`${Number(m[1]).toLocaleString('en')} is more tries than I can go through one by one, so I left that number open.`);
  const straight = 'equals n * p if n * p < 1 else 1';
  if (folds) return n?.equals(F(folds)) && !s.has(/\btickets?\b/) && !/\btickets?\b/.test(s.whole) ? done(straight) : { about: 'tries' };
  const total = p && n ? (p.times(n).gt(ONE) ? ONE : p.times(n)) : null;
  if (s.has(/\b(?:lose|miss|fail) # (?:and )?(?:then )?|\b(?:and )?then (?:i |you |it )?(?:will )?win\b/) && s.has(/\b(?:lose|miss|fail)\b/)) return { about: 'tries' };
  if (n && s.has(/\b(?:won't|will not|not going to|can't|cannot)\b(?! (?:miss|lose|fail|go wrong))/) && !s.has(new RegExp(NUMBER))) { notes.push('I read that as “it can’t happen”.'); return done('equals 0'); }
  const nothing = s.has(/\bmiss(?:es|ing)?\b(?! (?:it|1|the next))|\b(?:getting |get |with )?nothing\b|\bnever win\b|\bno (?:win|luck|drop)\b/);
  // "It takes 7 tries to get to 50%" puts the claim last.
  const claimed = s.takeNumber('\\bNUM\\b');
  if (isChance(claimed) && nothing) return done(s.claims(ONE.minus(claimed), true));
  if (isChance(claimed)) return done(total && !total.minus(claimed).abs().gt(F('1%')) && s.claims('x') === 'equals x' ? straight : s.claims(claimed));
  if (s.has(/\b(?:add(?:s)? up|multipl(?:y|ied)|sum)\b/)) return done(straight);
  if (s.has(UNLIKELY)) { notes.push(said.unlikely); return done('less than 1/2'); }
  if (n && s.has(ALMOST)) { notes.push(said.almost); return done('at least 95%'); }
  // With no odds given, it has to at least say that something is won.
  if (!p && !s.has(CERTAIN) && !s.has(/\b(?:get|gets|win|wins|hit|land|succeed|drop|happen|pay|find|see|enough|works?)\b/)) return { about: 'tries' };
  if (s.has(CERTAIN) || s.has(/\b(?:will|should|gets? (?:it|you|me|us|1)|to get|get it|wins?|enough|works?|a maximum of|at most|(?:means?|gives?) (?:you |me |us )?(?:at least )?(?:1|a|an)(?! (?:\w+ ){0,3}(?:chance|shot|odds)))\b/)) {
    if (s.has(LIKELY)) { notes.push(said.likely); return done('more than 1/2'); }
    // Ten tries at 1 in 10 is adding up. A hundred at 1 in 10 is just "plenty".
    if (!total || (total.gt(F('95%')) && p.times(n).lt(F('3/2')))) return done(straight);
    notes.push(said.certain);
    return done('equals 1');
  }
  if (s.has(LIKELY)) { notes.push(said.likely); return done('more than 1/2'); }
  if (total && total.gt(F('95%')) && p.times(n).lt(F('1.05')) && s.has(/\b(?:needs?|takes?|requires?)\b/)) return done(straight);
  return { about: 'tries' };
}

// Several things that all have to go right: answers, steps, parts.
function readChain(s) {
  const story = s.has(/\b(?:answers?|questions?|facts?|claims?|predictions?|exam|quiz|mcqs?|guess(?:es)?)\b/) ? 'exam' : 'steps';
  const typed = {}, frame = {}, notes = [];
  const done = (claim) => {
    if (claim !== 'equals p') literal(claim, typed, frame, ['p'], ['0', '1']);
    // "I'll probably get all 20" covers shorter exams too, not longer ones.
    if (typed.n && !/^(?:equals p|rises|falls)/.test(claim)) frame.n = /^(?:more than|at least)/.test(claim) ? ['1', typed.n] : /^(?:less than|at most)/.test(claim) ? [typed.n, '300'] : [typed.n, typed.n];
    return { found: { story, claim, typed, frame, notes } };
  };
  const way = /\bthe (?:more|longer)\b[^]*?\bthe (less|lower|smaller|harder|worse|riskier|weaker|more|higher|bigger|better|safer|stronger|easier)\b([^]*)$/.exec(s.text);
  if (way) {
    const bad = /\b(?:fail\w*|wrong|break\w*|broken|mistakes?|risk\w*|trouble)\b/.test(way[2]);
    const up = /^(?:more|higher|bigger|better|safer|stronger|easier)$/.test(way[1]);
    return done(up !== bad ? 'rises with n' : 'falls with n');
  }
  if (s.has(DENIED)) return { about: story, denied: true };
  // "I'll get a quarter of them right" is about a share, not about all of them.
  if (s.has(/(?:quarter|half|third|%) (?:of|on) (?:the(?! time)|my|your|all|them)\b/)) return { about: story };
  const m = s.take(/\b(\d+)[- ](?:\w+ )?(?=[\d.]+% (?:shots?|steps?|tasks?|parts?|legs?)\b)/) ?? s.take(/\b(\d+)[- ](?:\w+ )?(?:questions?|answers?|facts?|claims?|predictions?|lines?|steps?|stages?|parts?|components?|links?|tasks?|shots?|mcqs?|guesses|legs?)\b/);
  if (m && F(m[1]).gt(ONE) && !F(m[1]).gt(F(300))) typed.n = m[1];
  const p = s.takeNumber('\\bNUM\\b');
  if (!isChance(p) || !p.n) return { about: story };
  typed.p = String(p);
  const number = s.takeNumber('\\bNUM\\b');
  if (isChance(number)) {
    if (!number.equals(p) || s.claims('p') !== 'equals p') return done(s.claims(number.equals(p) ? 'p' : number));
    notes.push(example(`${percentText(p)}`, p.equals(F('95%')) ? '90% for each would mean 90% for all of them' : '95% for each would mean 95% for all of them'));
    return done('equals p');
  }
  const sound = soundsLike(s) ?? (s.has(/\b(?:will|must|should) all\b|\ball (?:will|work|hit|land|succeed)\b|\bwill (?:work|succeed|be (?:fine|right|perfect)|ace|nail)\b|\b(?:perfect score|full marks)\b/) ? { claim: 'equals 1', note: said.certain } : null);
  if (sound) { notes.push(sound.note); return done(sound.claim); }
  if (s.has(/\b(?:so|then|,) (?:is|are|does|do) (?:the|my|it|they)\b|\bso's\b|\bjust as\b|\bas (?:reliable|likely|sure|good|safe) as\b|\bsame\b/)) return done('equals p');
  return { about: story };
}

// A family's run of girls or boys, and what the next child will be.
function readBirths(s, count, sex) {
  const typed = {}, frame = {};
  if (count && F(count).gt(F(0)) && !F(count).gt(F(20))) typed.length = count;
  const girls = /^(?:girl|daughter)/.test(sex), notes = girls ? [] : ['I swapped the sides: a run of boys works just like a run of girls.'];
  const done = (claim) => {
    if (typed.length && /^(?:more|less) than/.test(claim)) frame.length = [typed.length, '1000'];
    return { found: { story: 'births', claim, typed, frame, notes } };
  };
  if (s.has(/\b(?:50-50|half|1 in 2|same|equally|no memory|even)\b|\b50%/) || s.has(DOES_NOT_MATTER)) return done('equals 1/2');
  if (s.has(DENIED)) return { about: 'births', denied: true };
  const rest = s.text.slice(s.text.lastIndexOf('#'));
  const next = /\b(girl|boy|daughter|son)\b/.exec(rest)?.[1];
  if (!next) return s.has(DUE) ? done(typed.length ? 'more than 1/2' : 'rises with length') : { about: 'births' };
  const other = /^(?:girl|daughter)/.test(next) !== girls;
  if (!s.has(DUE) && !soundsLike(s) && !s.has(/\b(?:will|must|should|going to|has to)\b/)) return { about: 'births' };
  if (s.has(/\b(?:less likely|unlikely|won't)\b/) !== !other) return done(typed.length ? 'less than 1/2' : 'falls with length');
  if (!s.has(DUE) && !s.has(LIKELY)) notes.unshift(said.likely);
  return done(typed.length ? 'more than 1/2' : 'rises with length');
}

// "Flip it ten times and you'll get five heads."
function readHalf(s) {
  s.text = s.text.replace(/\b((?:flip|toss|throw)\w*(?: (?:a|the|1|my|this))?(?: coin)?) twice\b/, '$1 2 times');
  if (s.has(/\b(?:in a row|straight|streak|run of|next|again|after (?!\d+ (?:coin )?(?:flips|tosses))|at least|at most|more than|less than|fewer than|most (?:likely|common)|expect\w*|average)\b/)) return null;
  const flips = s.take(/\b(?:flip|toss|throw)(?:s|ped|ed|ing)?(?: (?:a|the|1|my|this|any))?(?: fair| normal)?(?: coins?)? (\d+)(?: fair)?(?: times| coins)?\b/) ?? s.take(/\b(\d+) (?:fair )?(?:coin )?(?:flips?|toss(?:es)?|throws|coins|times)\b/);
  const n = flips ? Number(flips[1]) : null;
  const heads = /\b(\d+) (?:of (?:them|those) )?(?:(?:will|should|must) (?:be )?|are |be |come up )?(?:heads?|tails?)\b/.exec(s.text);
  const level = heads ? n !== null && Number(heads[1]) * 2 === n : s.has(/\b(?:half|equal numbers?|the same number|as many|evens? out|balances? out|closer (?:\w+ ){0,4}(?:50-50|50%))/) && s.has(/\b(?:heads?|tails?|evens? out|balances? out|closer)\b/);
  if (!level || (!n && s.has(/\b(?:chance|odds|probability|half the time)\b/))) return null;
  if (n !== null && (n % 2 || n < 2 || n > 1000)) return { about: 'half' };
  const notes = [];
  const close = s.has(/\b(?:about|around|roughly|approximately|close to|closer|near(?:ly|er)?|more or less|or so|almost)\b/), exactly = heads || s.has(/\b(?:exactly|precisely)\b/);
  // Five in ten is an example of a half, so the rule covers any number of flips.
  const done = (claim) => {
    if (n) notes.push(example(`${n} flips`, `${n === 20 ? 10 : 20} flips would mean ${n === 20 ? 5 : 10} heads`));
    return { found: { story: 'half', reading: close ? 'close' : 'exactly', claim, typed: n ? { n: String(n) } : {}, notes, unsure: !close && !exactly } };
  };
  if (s.has(DENIED)) return null;
  const way = /\bthe (?:more|longer)\b[^]*?\b(less|harder|rarer|more|closer|likelier|better|surer|evens?|balances?)\b/.exec(s.text);
  if (!n && way) return done(/^(?:less|harder|rarer)$/.test(way[1]) ? 'falls with n' : 'rises with n');
  if (!n) return { about: 'half' };
  const sound = soundsLike(s) ?? (s.has(/\b(?:will|should|must|gets?|means?|is|are|be|come up|gives?|lands?)\b/) ? { claim: 'equals 1', note: said.certain } : null);
  if (!sound) return { about: 'half' };
  notes.push(sound.note);
  return done(sound.claim);
}

// "1 in 4 people have it, so one of us four does."
const FOLK = '(?:people|persons|adults|men|women|kids|children|students|friends|classmates|colleagues|strangers|humans|patients|users|customers|babies|of us|of you)';
function readGroup(s) {
  const p = s.takeNumber(`\\b(\\d+ in \\d+|\\d+(?:\\.\\d+)?%)(?: of)?(?: all| the)?(?: ${FOLK}| (?:has|have|is|are|gets?|carry|carries|will))\\b`);
  const m = isChance(p) && (s.take(/\b(?:group|room|class|team|office|family|crowd|bus|table|party)s? (?:of|with) (?:only |just |about )?(\d+)\b/) ?? s.take(new RegExp(`\\b(\\d+) (?:random |other )?${FOLK}\\b`)) ?? s.take(/\b(?:us|you|them|of the|of my|of our) (\d+)\b/));
  if (!m || Number(m[1]) < 2 || Number(m[1]) > 300) return null;
  const n = F(m[1]), typed = { p: String(p), n: String(n) }, frame = {}, notes = [];
  const done = (claim) => {
    if (/n \* p/.test(claim)) notes.push('I read that as: it adds up. So a group half the size would have someone half the time.');
    else { literal(claim, typed, frame, ['p'], ['0', '1']); literal(claim, typed, frame, ['n'], ['1', '1000']); }
    return { found: { story: 'group', claim, typed, frame, notes } };
  };
  if (s.has(DENIED)) return { about: 'group', denied: true };
  const someone = s.has(/\bthere(?:'s| is| are| will be| must be) (?:at least |probably )?(?:1|some(?:one|body))\b|\b(?:(?:at least |about |probably )?1 (?:of|kid|child|student|man|woman|friend|has|have|is|will|would|must|should|person|probably|definitely)|some(?:one|body)|at least 1)\b/);
  if (!someone || s.has(/\b(?:exactly|only|just|nobody|no one|none|never)\b|\b(?:[2-9]|\d\d+) (?:of|will|have|are|would|should)\b/)) return { about: 'group' };
  const claimed = s.takeNumber('\\bNUM\\b');
  if (isChance(claimed)) return done(s.claims(claimed));
  if (s.has(/\bunlikely\b/)) { notes.push(said.unlikely); return done('less than 1/2'); }
  if (s.has(ALMOST)) { notes.push(said.almost); return done('at least 95%'); }
  if (s.has(LIKELY)) { notes.push(said.likely); return done('more than 1/2'); }
  const total = p.times(n);
  if (total.gt(F('95%')) && total.lt(F('1.05'))) return done('equals n * p if n * p < 1 else 1');
  notes.push(said.certain);
  return done('equals 1');
}

function readStreak(s) {
  const roulette = s.has(/\b(?:red|reds|black|blacks|roulette)\b/) && !s.has(/\b(?:heads|tails|coin)\b/);
  const story = roulette ? 'roulette' : 'streak';
  const typed = {}, frame = {};
  const done = (claim, notes = []) => {
    if (typed.length && /^(?:more|less) than/.test(claim)) frame.length = [typed.length, '1000'];
    return { found: { story, claim, typed, frame, notes } };
  };
  // The chance of a whole run is another question from what comes after one.
  if (s.has(/\b(?:chances?|odds|probability|likelihood) (?:of|for|to) (?:\w+ )?(?:a |the )?(?:\d+|many|all|both) ?(?:heads?|tails?|reds?|blacks?|in a row|times)\b/)) return { about: story };
  if (s.has(/\d% (?:heads|tails|reds?|blacks?)\b|\bat least 1 (?:heads?|tails?|reds?|blacks?)\b/)) return { about: story };
  // The streak side is whatever came up; the story asks about the other side.
  s.text = s.text.replace(/\b(heads|tails|reds?|blacks?) twice\b/, '$1 2 times');
  const sides = [...s.text.matchAll(/\b(head|tail|red|black)s?\b/g)].map((m) => m[1]), first = sides[0] ?? '';
  const m = s.take(/\b(\d+)(?: \w+)? (?:in a row|straight|times|heads|tails|reds|blacks)\b/) ?? s.take(/\bafter (\d+)\b/);
  if (m && F(m[1]).gt(F(0)) && !F(m[1]).gt(F(200))) typed.length = m[1];
  if (s.has(/\b(?:50-50|same|1 in 2|half|equally likely|no memory|doesn't (?:remember|care|know|matter)|independent|still even)\b/) || s.has(DOES_NOT_MATTER)) return done(roulette ? 'same for every length' : 'equals 1/2');
  if (s.has(/\b(?:doesn't|don't|does not|do not|won't|didn't|can't) (?:really |actually )?(?:make|mean|change|affect|increase|raise|help|influence)\b(?= [a-z])/)) return done(roulette ? 'same for every length' : 'equals 1/2');
  const number = s.takeNumber('\\b(\\d+(?:\\.\\d+)?%)');
  if (isChance(number)) return done(s.claims(number));
  // "Heads again" and "bet on heads" after a run of heads are about the run going on.
  // "Bet on red every time" says nothing about a run.
  if (!typed.length && !s.has(/\b(?:after|in a row|streaks?|runs?|due|overdue|longer|more|less|hasn't|haven't|keeps?|came|comes?|coming|landed|last|past|next|turn|again)\b/)) return { about: story };
  const again = (sides.length > 1 && sides.at(-1) === first) || s.has(/\b(?:again|another|keeps? going|continue|hot|stay)\b/);
  const down = s.has(/\b(?:less likely|unlikely|can't (?:keep|continue)|won't|less)\b/);
  const turned = sides.length > 1 && !again && !s.has(/\b(?:heads|tails|reds?|blacks?) (?:\d|half|just as|as) ?|\b\d+ (?:heads|tails|reds?|blacks?)\b[^]*\b(?:\d+|equally|as many) (?:heads|tails|reds?|blacks?)\b|\bmost likely\b/) && (s.has(LIKELY) || s.has(ALMOST) || s.has(/\b(?:will|must|should|going to|has to|gotta|comes? next|is next)\b/));
  if (!down && !turned && !s.has(DUE) && !s.has(/\bthe (?:longer|more)\b[^]*\bmore\b/) && !(again && s.has(LIKELY))) return { about: story };
  // With no second side named, "due" is about the other side and "less likely" about the run.
  const other = (sides.length > 1 ? again : again || down) === down;
  const notes = first === 'tail' && typed.length ? ['I swapped the sides: a run of tails works just like a run of heads.'] : [];
  if (!other) notes.push(`I read that as: ${roulette ? 'black' : 'tails'} is less likely next.`);
  if (turned && typed.length && s.has(ALMOST)) return done('at least 95%', [...notes, said.almost]);
  if (typed.length) return done(other ? 'more than 1/2' : 'less than 1/2', notes);
  return done(other ? 'rises with length' : 'falls with length', notes);
}

// ---------------------------------------------------------------- the puzzles

// A host who might have opened the door with the car.
export const BLIND = /\b(?:at random|random(?:ly)?|by (?:luck|chance|accident)|(?:doesn't|does not|didn't) know|without knowing|has no idea)\b/;
function readDoors(s) {
  const blind = s.has(BLIND);
  const done = (claim, notes = []) => ({ found: { story: 'doors', edit: blind ? 'drop:host:car' : undefined, claim, typed: {}, notes } });
  if (s.has(/\b(?:unless|if) (?:my|your|the) (?:first|original) (?:pick|choice|door|guess) (?:was|is|were) (?:right|correct|wrong|a goat|the car)\b/) && !new RegExp(NUMBER).test(s.text)) return { about: 'doors', why: 'Right. So how often is your first pick the car?' };
  if (s.has(DOES_NOT_MATTER) || s.has(/\b(?:doesn't|does not|won't) (?:really |actually )?help\b|\bjust as (?:good|likely|well)\b|\bno better\b/) || (s.has(/\bthe same\b/) && s.has(/\bswitch/) && s.has(/\b(?:stay|stick|keep)/))) return done('equals 1/2');
  if (s.has(/\b(?:2 in 3|2 thirds|6[67](?:\.\d+)?%)/) || (s.has(/\b(?:twice|2 times|double)\b/) && s.has(/\bswitch/))) return done('equals 2/3');
  if (s.has(/\b(?:1 in 3|a third|33(?:\.\d+)?%)/) && s.has(/\bswitch/) && !s.has(/\bstay|stick|keep/)) return done('equals 1/3');
  if (s.has(/\b(?:1 in 3|a third|33(?:\.\d+)?%)/) && s.has(/\b(?:stay|stick|keep|your door|first door|original)/)) return done('equals 2/3');
  if (s.has(/\b(?:50-50|half|1 in 2|equally|even|equal|same (?:chance|odds)|either|no difference)\b|\b50%/)) return done('equals 1/2');
  if (s.has(/\b(?:should|always|better|best|more likely|doubles?|improves?|helps?|pays|wins? more|smart)\b/) && s.has(/\bswitch|chang|swap/) && !s.has(/\b(?:never|don't|shouldn't|not) (?:switch|change|swap)|pointless\b/)) return done('more than 1/2', ['I read that as: switching wins more than half the time.']);
  if (s.has(/\b(?:should|always|better|best|more likely|smart)\b/) && s.has(/\bstay|stick|keep|never (?:switch|change|swap)|don't (?:switch|change|swap)/)) return done('less than 1/2', ['I read that as: switching wins less than half the time.']);
  return { about: 'doors' };
}

function readChildren(s) {
  if (s.has(/\b(?:next|another|expecting|due|after (?:\d+|a) (?:girl|boy|daughter|son)s?|the (?:3rd|4th|5th|6th|third|fourth|fifth|sixth)|trying for)\b|\ba (?:3rd|4th|5th|third|fourth|fifth) (?:would|will|child|baby|kid|1|is|should)\b/)) {
    const run = s.take(/\b(\d+) (girl|boy|daughter|son)s?\b(?: in a row)?/) ?? s.take(/\bafter (?:a|(1)) (girl|boy|daughter|son)\b/) ?? s.take(/\b(?:after|run of|so many|all|only)(?: \w+){0,2}? ()(girl|boy|daughter|son)s\b/);
    if (run) return readBirths(s, run[1] ?? '1', run[2]);
    if (s.has(/\bnext\b/) && s.has(/\b(?:50-50|half|1 in 2)\b|\b50%/) && !s.has(DENIED)) return readBirths(s, '', 'girl');
  }
  s.text = s.text.replace(/\b(?:a )?(?:boys?|girls?) or (?:a )?(?:boys?|girls?)\b/g, s.has(/\bother\b/) ? 'a boy' : 'either');
  const older = s.has(/\b(?:older|oldest|eldest|elder|first(?:born)?|younger|youngest)\b/);
  const met = s.has(/\b(?:met|meet|saw|see|seen|opens? the door|answers? the door|introduc\w+|bumped|walk(?:s|ed|ing)? (?:in|with))\b/);
  const reading = older ? 'older' : met ? 'met' : 'asked';
  const girls = [...s.text.matchAll(/\b(girl|boy|daughter|son)s?\b/g)].map((m) => /^(?:girl|daughter)/.test(m[1]));
  if (!girls.length || !s.has(/\b(?:2|both|other|1 of|at least 1|the (?:younger|youngest|older|oldest|elder|eldest|first|second)|sibling|brother|sister)\b/)) return { about: 'children' };
  // The claim can be about a match ("the other is a boy too") or about the other
  // sex. If only the other child is mentioned, the one we know about is the boy.
  const alone = girls.length === 1 && (s.has(/\bother\b/) || !s.has(/\b(?:1 of|1 (?:is|was)|at least 1|older|oldest|elder|eldest|first(?:born)?|younger|youngest|met|saw|(?:have|has|with|had) (?:a|1))\b/)) && !s.has(/\b(?:too|also|as well|the same)\b/);
  const match = alone ? !girls[0] : girls.every((g) => g === girls[0]);
  const notes = (girls.every(Boolean) && !alone) || (girls[0] && s.has(/\b(?:if|since|given|when|know|least|1)\b[^,]*\b(?:girl|daughter)\b[^]*\b(?:other|both|second|younger|older)\b/)) ? ['I swapped girls for boys. It works the same way round.'] : [];
  const done = (claim) => ({ found: { story: 'children', reading, claim, typed: {}, notes, unsure: !older && !met } });
  if (s.has(DENIED)) return { about: 'children', denied: true };
  if (s.has(/\b(?:1 in 3|a third|33(?:\.\d+)?%)/)) return done(match ? 'equals 1/3' : 'equals 2/3');
  if (s.has(/\b(?:2 in 3|2 thirds|6[67](?:\.\d+)?%)/)) return done(match ? 'equals 2/3' : 'equals 1/3');
  if (s.has(/\b(?:50-50|half|1 in 2|equally likely|even (?:chance|odds)|just as likely|coin (?:flip|toss)|independent|doesn't (?:matter|affect|change))\b|\b50%/)) return done('equals 1/2');
  if (s.has(/\b(?:more|probably|likely)\b/) && !s.has(/\b(?:less|un)likely\b|\bless\b|\bnot\b/)) return done(match ? 'more than 1/2' : 'less than 1/2');
  return { about: 'children' };
}

// "Someone in a class of 30 shares my birthday." One of the two is fixed, which
// makes it a different story from any two people sharing one.
function readMyBirthday(s) {
  const m = s.take(/\b(?:class|room|group|party|team|office|crowd|with|of) (?:of |with |only |just )?(\d+)\b/) ?? s.take(/\b(\d+) (?:\w+ )?(?:people|students|guests|friends|kids|children|of us|classmates|strangers|colleagues)\b/);
  if (!m || Number(m[1]) < 1 || Number(m[1]) > 1000 || s.has(DENIED) || s.has(/\b(?:no ?(?:one|body)|none)\b/)) return { about: 'mine' };
  const typed = { people: m[1] }, frame = {}, notes = [];
  const done = (claim, note) => {
    if (note) notes.push(note);
    if (!/people/.test(claim)) literal(claim, typed, frame, ['people'], ['1', '1000']);
    return { found: { story: 'mine', claim, typed, frame, notes } };
  };
  const number = s.takeNumber('\\bNUM\\b');
  if (isChance(number)) return done(number.equals(F(m[1]).over(F(365))) ? 'equals people / 365' : s.claims(number));
  if (s.has(/\b(?:rare|weird|strange|coincidence|surpris\w+)\b/)) return done('less than 1/2', said.unlikely);
  const sound = soundsLike(s) ?? (s.has(/\b(?:will|must|should)\b|\bsome(?:1|one|body) (?:shares|has)\b/) ? { claim: 'equals 1', note: said.certain } : null);
  return sound ? done(sound.claim, sound.note) : { about: 'mine' };
}

function readBirthday(s) {
  const straight = 'equals people / 365';
  const typed = {}, frame = {};
  // "No two people share one" asks the question the other way round.
  const nobody = s.has(/\bno (?:2|one|body)\b|\bnobody\b|\bnone of (?:them|us)\b|\b(?:all|everyone|everybody)\b[^.]*\bdifferent\b/);
  const turned = (claim) => {
    const [, kind, v] = /^(equals|more than|less than|at least|at most) (\S+)$/.exec(claim) ?? [];
    return kind ? `${{ 'more than': 'less than', 'less than': 'more than', 'at least': 'at most', 'at most': 'at least' }[kind] ?? kind} ${ONE.minus(F(v))}` : claim.replace('rises', 'falls');
  };
  const done = (claim, notes = []) => {
    const mine = nobody && claim !== straight ? turned(claim) : claim;
    if (mine !== straight) literal(mine, typed, frame, ['people'], ['2', '400']);
    return { found: { story: 'birthday', claim: mine, typed, frame, notes } };
  };
  if (s.has(/\b(?:everyone|everybody|all)\b[^.]*\bshar/)) return { about: 'birthday' };
  if (s.has(/\b(?:my|your|his|her) (?:own )?birthdays?\b|\b(?:birthdays?|same day) (?:with|as) (?:me|you|him|her)\b/)) return readMyBirthday(s);
  if (s.take(/\b1 in 36[56]\b/)) {
    typed.people = /\b(?:room|group|class|party) of (\d+)\b/.exec(s.text)?.[1] ?? '2';
    return done('equals 1/365');
  }
  if (s.has(/\bpairs?\b/) && s.has(/\b(?:365|compare|divided?|number of pairs|every pair)\b/) && !s.has(/\b(?:half|50-50)\b|\d%/)) return done('equals people * (people - 1) / 730');
  if (s.has(/\b(?:divided by|out of|over|in|\/) ?365\b|\b(?:183|182|half of 365|half (?:the(?! time)|as many))\b/)) return done(straight);
  // The two who share it aren't the size of the room.
  s.take(/\b(?:(?:at least|any|no|that|some|exactly) )?2 (?:random |different )?(?:of (?:them|us|you|the \w+) |people |persons |students |friends |kids |strangers )?(?=(?:\w+ ){0,7}(?:shar\w+|the same|same|match\w*))/);
  const m = s.take(/\b(?:class|room|group|party|team|office|crowd|bus|set|with|of) (?:of |with |only |just )?(\d+)\b/) ?? s.take(/\b(\d+) (?:\w+ )?(?:people|students|guests|players|friends|kids|children|of us|classmates|persons|random|strangers|colleagues)\b/);
  if (m && F(m[1]).gt(ONE) && !F(m[1]).gt(F(400))) typed.people = m[1];
  const number = s.takeNumber('\\bNUM\\b');
  if (isChance(number)) return done(s.claims(number));
  if (typed.people && s.has(/\b(?:need|needs|takes?|have to have|until|before)\b/) && (s.has(LIKELY) || s.has(CERTAIN))) {
    const fewer = String(Number(typed.people) - 1), sure = !s.has(LIKELY);
    if (sure || nobody || Number(typed.people) < 3) return { about: 'birthday' };
    typed.people = undefined;
    frame.people = ['2', fewer];
    return { found: { story: 'birthday', claim: 'less than 1/2', typed: {}, frame, notes: [`I read that as: with fewer than ${Number(fewer) + 1}, it’s less than half.`] } };
  }
  if (s.has(/\bthe (?:more|bigger|larger)\b.*\bthe (?:more|higher|bigger|greater|likelier)\b/)) return done('rises with people');
  if (s.has(/\b(?:no way|impossible|can't)\b/)) return done('equals 0', ['I read that as “it can’t happen”.']);
  if (s.has(/\b(?:unlikely|rare|rarely|coincidence|surpris\w+|small|low|slim|tiny|hardly|improbable|strange|weird|almost no|less than half|never)\b/)) return done('less than 1/2', [said.unlikely]);
  if (s.has(ALMOST)) return done('at least 95%', [said.almost]);
  if (s.has(CERTAIN)) return done('equals 1', [said.certain]);
  if (s.has(LIKELY) || s.has(/\bmore than half\b/)) return done('more than 1/2', [said.likely]);
  return { about: 'birthday' };
}

function readSize(s) {
  const done = (claim) => ({ found: { story: 'hospital', claim, typed: {}, notes: s.has(/\b(?:hospital|birth|bab(?:y|ies))/) ? [] : ['I’m using hospitals as the example: a day of births is a sample, and a big hospital has bigger samples.'] } });
  // Only what chance does to small numbers. "Small towns have more crime" is about
  // something else, and polls of 1,000 and 1,000,000 really are about as good.
  const sizes = [...s.text.matchAll(/\b\d+\b(?!%)/g)].map((m) => Number(m[0]));
  if (sizes.length > 1 && Math.min(...sizes) >= 100) return { about: 'hospital' };
  if (!s.has(/\b(?:days?|extreme\w*|\w*reliab\w+|averages?|likely|common|often|accura\w+|var\w+|lopsided|swings?|swingy|estimates?|noisy|noisier|unusual|size)\b|\d%|\bas good\b/) && !(s.has(/\b(?:hospitals?|births|samples?)\b/) && s.has(/\b(?:closer|half|even|balanced|steadier|happens?|more|less|fewer)\b/) && !s.has(/\bhave more (?:boys|girls|babies|births|patients|doctors)\b/))) return { about: 'hospital' };
  if (s.has(DOES_NOT_MATTER) || s.has(/\b(?:same|equally|equal|just as|as (?:reliable|accurate|good|likely|often|common) as|no difference|either way|as many)\b/)) return done('same for every births');
  const swing = '(?:extreme\\w*|likely|often|common|lopsided|variable|unusual|unreliable|days|swings?)';
  if (s.has(new RegExp(`\\b(?:small(?:er)?|few(?:er)?|little|tiny)\\b[^.]*\\b(?:more (?:of (?:those|these|such) )?${swing}|extreme|lopsided|swings?|var(?:y|ies|iable)|unreliable|less reliable|noisy|noisier|wild)\\b|\\b(?:big(?:ger)?|larger?|more)\\b[^.]*\\b(?:less (?:of (?:those|these|such) )?${swing}|fewer|closer|steadier|reliable|stable|better estimates?|the better|more accurate)\\b`))) return done('falls with births');
  if (s.has(new RegExp(`\\b(?:big(?:ger)?|larger?)\\b[^.]*\\bmore (?:of (?:those|these|such) )?${swing}\\b`))) return done('rises with births');
  const there = /\b(more|less)(?: often| common| likely| frequent)? (?:in|at|with|for|among) (?:the )?(small|few|tiny|big|larg)\w*\b/.exec(s.text);
  if (there) return done((there[1] === 'more') === /^(?:small|few|tiny)/.test(there[2]) ? 'falls with births' : 'rises with births');
  return { about: 'hospital' };
}

// ---------------------------------------------------------------- choosing a topic

const CHAIN = /\b(?:each|every|all (?:the )?)\b[^.]*\b(?:answers?|questions?|facts?|claims?|predictions?|lines?|steps?|stages?|parts?|components?|links?|legs?|tasks?)\b|\b(?:answers?|questions?|steps?|stages?|parts?|components?|links?|legs?|tasks?|shots?|guesses)\b[^.]*\b(?:all|each|every\w*)\b|\bthe (?:more|longer) (?:the )?(?:questions?|steps?|stages?|parts?|components?|links?|chain|plan)\b|\b\d+ (?:steps|parts|stages|components|tasks|questions|answers) (?:with|at) (?:a )?\d/;
const TOPICS = [
  [/\bbirthdays?\b|\b365\b(?=[^]*\b(?:people|share|same|born)\b)|\b(?:people|share|same|born)\b[^]*\b365\b/, readBirthday],
  [/\bmonty\b|\bhost\b[^]*\bswitch|\bswitch\w*\b[^]*\bhost\b|\b2 doors\b[^]*\b(?:50-50|half|equal\w*|even)\b|\b(?:stay\w*|stick\w*|chang\w+)\b[^]*\bdoors?\b|\b(?:chang\w+|switch\w*|swap\w*) (?:the |your |my )?doors?\b|\bdoors?\b[^]*\b(?:host|switch\w*|goats?|car|prize|open\w*|chang\w+|stay\w*|stick|swap)\b|\b(?:host|switch\w*|goats?|prize)\b[^]*\bdoors?\b|\b(?:stick|stay|stay put)\b[^]*\b(?:switch|swap|change)\b|\b(?:switch|swap)\b[^]*\b(?:stick|stay)\b|\b(?:stick|stay)(?:ing)? with (?:your|the|my) (?:original|first)\b|\balways switch\b|\bswitching\b[^]*\b(?:wins?|50-50|chance|1 in 2|1 in 3|2 in 3)\b/, readDoors],
  [/\b(?:hospitals?|births|babies|newborns?)\b|\b(?:small|big|large|tiny)\w* (?:schools?|class(?:es)?|towns?|teams?|groups?)\b|\bsample(?:s| sizes?)?\b|\baverages? of \d+\b|\b(?:survey|poll)s?\b[^]*\b(?:size|small\w*|big\w*|large\w*|people)\b/, readSize],
  [/\b(?:child|children|kids?|siblings?|sons?|daughters?|boys?|girls?)\b/, readChildren],
  [/\b(?:heads|tails|coins?|flips?|roulette|reds?|blacks?)\b|\ba (?:head|tail)\b/, readStreak],
];

const READERS = {
  ...Object.fromEntries(Object.keys(DETECTORS).map((place) => [place, (s) => readDetector(s, place)])),
  test: (s) => readTest(s), twice: (s) => readTest(s), negative: (s) => readTest(s), rain: readTries, exam: readChain, steps: readChain, births: readChildren, tries: readTries, due: readTries, streak: readStreak,
  roulette: readStreak, half: (s) => readHalf(s) ?? { about: 'half' }, group: (s) => readGroup(s) ?? { about: 'group' }, doors: readDoors, children: readChildren, birthday: readBirthday, mine: readBirthday, hospital: readSize,
};

// `about` is the story already on the table, so that a rewrite such as "it
// depends on how common it is" doesn't have to mention the test again.
export function readSentence(text, about = null) {
  const read = (reader) => { const s = new Sentence(text); return allUsed(s, reader(s)); };
  const own = read(readTopic);
  if (own?.found || !READERS[about]) return own;
  const again = read(READERS[about]);
  return again?.found ? again : own ?? again;
}

// Every number in a sentence is there for a reason. If one was never used, the
// reading can't be trusted, however sensible it looks. Numbers that only repeat
// what was already understood are fine, and so are "one" and "two" as words.
const EXACTING = new Set(['test', 'twice', 'negative', ...Object.keys(DETECTORS), 'tries', 'rain', 'group', 'mine', 'exam', 'steps', 'births', 'streak', 'roulette']);
const NOT_THAT = new RegExp(`\\b(?:not|isn't|aren't|never|wasn't) (?:really |actually |just |exactly |always |even |quite |about |a )?(?:${NUMBER})(?!\\w)(?![^.]*\\bbut\\b)`);
const ANY_NUMBER = new RegExp(`(?<![\\w.%])(?:${NUMBER}|\\d+(?:\\.\\d+)?)(?![\\w%])`, 'g');
export function allUsed(s, reading) {
  if (reading?.found && NOT_THAT.test(s.whole)) return { about: reading.found.story, denied: true };
  if (!reading?.found || !(EXACTING.has(reading.found.story) || (reading.found.story === 'birthday' && !/people/.test(reading.found.claim)))) return reading;
  const { story, claim, typed = {} } = reading.found;
  const known = Object.values(typed).map(F), claimed = /(\d+(?:\/\d+|%)?)$/.exec(claim)?.[1];
  if (claimed) known.push(F(claimed), ONE.minus(F(claimed)));
  if (typed.right) known.push(ONE.minus(F(typed.right)));
  if (typed.p && typed.n && !F(typed.p).times(F(typed.n)).gt(ONE)) known.push(F(typed.p).times(F(typed.n)));
  if (/^same/.test(claim)) known.push(F('1/2'));
  const run = /^(?:streak|roulette|births)$/.test(story), dice = typed.p === '1/6' || s.has(/\b(?:dice|die|roll\w*)\b/);
  const left = s.text.match(ANY_NUMBER)?.find((n) => {
    if (/^[12]$/.test(n) || (dice && /^[1-6]$/.test(n)) || (run && /^(?:\d+|a third|a quarter)$/.test(n))) return false;
    return !known.some((k) => k.equals(value(n)));
  });
  return left ? { about: story, left } : reading;
}

function readTopic(s) {
  if (s.text.trim().length < 4) return null;
  // The words for the two chances people mix up, for those who know them.
  if (s.has(/\bprecision\b/) && s.has(/\b(?:recall|sensitivity)\b/)) {
    s.text = s.text.replace(/\b(?:the |its )?precision\b/g, 'a positive').replace(/\brecall\b/g, 'sensitivity');
    return readTest(s);
  }
  if (s.has(CHAIN) && s.has(new RegExp(`(?:${NUMBER})|\\bthe (?:more|longer)\\b`)) && !s.has(/\b(?:positives?|negatives?|sick|disease)\b/)) return readChain(s);
  for (const [place, { topic }] of Object.entries(DETECTORS)) if (s.has(topic)) return readDetector(s, place);
  // "If the test says cancer" is a positive by another name.
  s.text = s.text.replace(/\b(tests?|screen\w*|scans?|mammograms?) (?:says?|said|shows?|showed|finds?|found|comes? (?:back|out)|came (?:back|out))(?: that)? (?:(?:i'm|you're|i am|you are|i have|you have|i've got|you've got|it's) )?(?:sick|ill|infected|cancer|covid|yes|the disease|an? ((?:very |really )?(?:rare|common) )?(?:disease|condition|illness))\b/, (_, test, how) => `${test} positive${how ? ` for a ${how}disease` : ''}`);
  if (s.has(TESTING) && s.has(TEST_WORDS)) return readTest(s);
  if (s.has(/\b(?:positives?|negatives?)\b/) && s.has(/\b(?:disease|sick|ill|infect\w+|results?|accura\w+|false|healthy|ha(?:ve|s) it|sensitiv\w+|specific\w*|prevalence|base rate|second|2nd|twice|rare|common)\b/)) return readTest(s);
  if (!s.has(/\bbirthdays?\b/)) {
    // Both need all their numbers to be there, so they look at a copy first.
    const copy = () => Object.assign(new Sentence(''), { text: s.text });
    for (const [topic, read] of [[/\b(?:heads?|tails?|coins?|flips?)\b/, readHalf], [/./, readGroup]]) {
      const c = copy(), early = s.has(topic) && read(c);
      if (early) { s.text = c.text; return early; }
    }
  }
  if (s.has(COIN_HIT) && !s.has(/\bin a row\b|\bnext\b|\bstraight\b/)) return readTries(s);
  for (const [topic, read] of TOPICS) if (s.has(topic)) return read(s);
  const chance = new RegExp(`\\b\\d+ in \\d+\\b|\\d%|\\bchance|\\bodds\\b|\\blucky?\\b|\\blottery\\b|\\braffle\\b|\\bguaranteed?\\b`);
  if (s.has(/\b(?:die|dice)\b/) && s.has(/\b(?:roll\w*|throw\w*|\d+ (?:dice|times))\b/)) return readTries(s);
  if (s.has(/\brain\w*\b/) && s.has(/\d%|\d in \d/)) return readTries(s);
  if (s.has(/\b(?:keep|long enough|enough times|eventually|sooner or later)\b/) && s.has(/\b(?:win|roll\w*|pull\w*|spin\w*|lottery|jackpot|odds|chance)\b/)) return readTries(s);
  if (s.has(EACH) && s.has(/\beach\b/)) return readTries(s);
  if (s.has(/\b(?:losing|cold|dry|unlucky|bad) (?:streak|spell|run|patch)\b|\b(?:run|string|streak) of (?:bad luck|losses|misses|failures|rejections)\b/)) return readTries(s);
  if (s.has(/\breject\w*\b|\bturned down\b/) && s.has(/\bnext\b/)) return readTries(s);
  if (s.has(/\b(?:trying(?: it)? twice|\d+ (?:tries|attempts|goes|shots|rolls|pulls|spins|games))\b/) && s.has(/\b(?:doubles?|triples?|twice|\d+ times) (?:the |my |your |our )?(?:chances?|odds)\b/)) return readTries(s);
  if (s.has(/\bthe more (?:\w+ )?(?:you|i|we|they) (?:try|play|roll|pull|spin|buy|open|enter|apply)\b.*\bthe (?:better|higher|bigger|greater|more likely|likelier)\b/)) return readTries(s);
  if (s.has(new RegExp(`\\bthe more\\b[^]*\\bthe (?:more likely|likelier|better|higher|bigger)\\b[^]*\\bnext (?:1|${TRY})\\b`))) return readTries(s);
  if (s.has(/\b(?:every|each) (?:time|loss|miss|fail\w*|losing \w+)\b/) && s.has(/\b(?:los(?:e|es|s|ing)|miss\w*|fail\w*)\b/) && s.has(/\b(?:chances?|odds|closer|likely|due)\b/)) return readTries(s);
  if (s.has(/\b(?:chance|odds|probability|(?:success|failure|acceptance|win|hit) rate)\b/) && s.has(/\b(?:each|every|per)\b|\brate\b/) && (s.has(EACH) || s.has(new RegExp(`\\b\\d+ ${PER.exec(s.text)?.[1] ?? '#'}(?:e?s)?\\b`)))) return readTries(s);
  if (s.has(chance) && s.has(new RegExp(`\\b${TRY}\\b|\\bafter \\d+\\b|\\bnext\\b|\\bdue\\b`))) return readTries(s);
  if (s.has(/\b(?:miss|lost|losing|loss|lose|fail)\w*\b|\bwithout (?:a )?(?:win|hit|drop|winning)\b|\bno (?:wins|hits|drops|[1-6]s|sixes)\b|\b(?:hasn't|haven't) (?:paid|won|hit|landed|rolled|got\w*|had|seen)\b/) && s.has(/\b(?:next|due|overdue|about to)\b/) && s.has(new RegExp(`\\b${TRY}\\b|\\bwin\\b|\\b(?:slots?|casino|jackpot|in a row)\\b`)) && !s.has(/\b(?:rain|flood|earthquake|storm|snow)\w*\b/)) return readTries(s);
  return null;
}
