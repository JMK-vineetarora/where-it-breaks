// The same story in other places. Something is there or it isn't. A detector of
// some kind goes off for it, and sometimes for everything else. All anyone sees
// is that it went off.
//
// Each entry gives the words for one place, and `hear`: how to turn a sentence
// about it into the same sentence about a medical test. That way one reader and
// one program serve them all, and a place is only ever a change of words.

const PEOPLE = { one: 'person', many: 'people', who: true };
const things = (one, many) => ({ one, many, who: true, rel: 'that', things: true });

export const DETECTORS = {
  essay: {
    run: { one: 'student', many: 'students', who: true },
    real: ['used_ai', 'used AI', 'wrote it themselves'], goes: ['flagged', 'get flagged', 'don’t get flagged'],
    common: ['How common AI use is', '{} students used AI', 'however common AI use is', 'AI use gets more common'],
    tool: 'detector', rarer: 'AI use is',
    catches: ['How many AI users it catches', 'it catches {} of those who used AI'], slips: ['How many honest students it flags', 'it flags {} of those who didn’t'],
    twice: 'They get flagged twice, by two separate detectors',
    topic: /\b(?:ai|gpt|chatgpt|plagiarism|cheat\w*)[ -](?:writing |text |essay )?(?:detect\w+|checkers?)\b|\b(?:turnitin|gptzero)\b|\bdetectors?\b[^]*\b(?:ai|chatgpt|essays?|homework|students?)\b|\b(?:essays?|homework|assignment|students?|cheat\w*)\b[^]*\b(?:flagged|flags?|detectors?)\b|\bflag\w*\b[^]*\b(?:essays?|homework|students?|cheat\w*|ai|chatgpt)\b/,
    hear: [
      [/\b(?:says?|said|thinks|shows|reports|claims) (?:that )?(?:(?:it|this|that|you|i|an? \w+|(?:my|your|the|their) \w+)(?:'s| is| was| were|'re| are)? )?(?:(?:written|made|generated|done) (?:by|with|using) )?(?:used )?(?:ai|chatgpt|a bot)(?:[- ](?:written|generated|made))?\b/g, 'positive'],
      [/\b(?:flags?|flagged|flagging|catches|caught|accuses|accused)\b(?! (?:about |only |up to )?\d)/g, 'positive'],
      [/\b(?:written|done|made) (?:it )?(?:by (?:an? |the )?(?:humans?|students?|people|person|hand|me)|(?:by )?(?:themsel|yoursel|mysel|himsel|hersel)\w+)\b|\bhuman[- ]written\b|\b(?:honest|innocent)\b|\b(?:didn't|did not|haven't|never) (?:use|used|cheat|cheated)(?: (?:ai|chatgpt|it))?\b|\bwrote it (?:themsel|yoursel|mysel)\w+\b/g, 'healthy'],
      [/\b(?:written|made|generated|done) (?:by|with|using) (?:an? )?(?:ai|chatgpt|gpt|bot|machine)\b|\bai[- ](?:written|generated|made)\b|\b(?:used|uses|using|use) (?:ai|chatgpt|gpt)\b|\bcheat(?:ed|ing|er|ers|s)?\b(?! ?(?:detect|check))|\bai users?\b/g, 'sick'],
      [/\b(?:(?:ai|gpt|chatgpt|plagiarism|cheating)[ -])?(?:writing |text |essay )?(?:detectors?|detection (?:software|tools?)|checkers?)\b|\b(?:turnitin|gptzero)\b/g, 'test'],
      [/\b(?:is|was|it's|be|are)( definitely| probably| certainly)? ai\b/g, 'is$1 sick'],
    ],
  },

  spam: {
    run: things('email', 'emails'),
    real: ['spam', 'are spam', 'are real'], goes: ['blocked', 'get blocked', 'get through'],
    common: ['How common spam is', '{} emails are spam', 'however common spam is', 'spam gets more common'],
    tool: 'filter', rarer: 'spam is',
    catches: ['How much spam it catches', 'it catches {} of spam'], slips: ['How much real mail it blocks', 'it blocks {} of real mail'],
    twice: 'They get blocked twice, by two separate filters',
    topic: /\bspam\b|\bjunk (?:mail|folder|filter)\b/,
    hear: [
      [/\b(?:spam|junk|mail|email)[ -]?(?:filters?|detectors?|blockers?)\b|\bfilters?\b/g, 'test'],
      [/(?:\b(?:goes|went|go|ends? up|lands?|is|are) )?\b(?:to|in|into) (?:the |my |your )?(?:spam|junk)(?: folder| box)?\b/g, 'positive'],
      [/\b(?:marks?|marked|flags?|flagged|labels?|labell?ed)(?: (?:it|an? (?:email|message)|emails?|mail|something))? as (?:spam|junk)\b|\bsays? (?:it's |it is )?(?:spam|junk)\b|\b(?:blocks?|blocked|flags?|flagged|catches|caught|stops?|stopped|marks?|marked)\b(?! (?:about |only |up to )?\d)/g, 'positive'],
      [/\b(?:not|isn't|aren't) (?:actually |really )?(?:spam|junk)\b|\b(?:real|genuine|legit\w*|normal|important|safe)\b/g, 'healthy'],
      [/\b(?:spam|junk(?: mail)?)\b/g, 'sick'],
    ],
  },

  smoke: {
    run: { one: 'day', many: 'days', prep: 'on' },
    real: ['fire', 'there’s a fire', 'there’s no fire'], goes: ['rings', 'the alarm goes off', 'the alarm stays quiet'],
    question: 'on what share of them is there a fire?',
    common: ['How common fires are', 'there’s a fire on {} days', 'however common fires are', 'fires get more common'],
    tool: 'alarm', rarer: 'fires are',
    catches: ['How many fires it goes off for', 'it goes off for {} of fires'], slips: ['How often it goes off for nothing', 'it goes off on {} of days with no fire'],
    twice: 'Two separate alarms both go off',
    topic: /\b(?:smoke|fire) (?:alarms?|detectors?)\b|\balarms?\b[^]*\b(?:fire|smoke)\b/,
    hear: [
      [/\b(?:smoke|fire) (?:alarms?|detectors?)\b|\balarms?\b(?! bell)/g, 'test'],
      [/\b(?:goes|go|went|going) off\b|\brings?\b|\bsounds?\b|\bbeeps?\b/g, 'positive'],
      [/\b(?:no|not a|isn't a|without a) (?:real )?fire\b|\b(?:for nothing|burnt toast|false)\b/g, 'healthy'],
      [/\b(?:there's|there is|there must be|it's|is|means) (?:actually |really |definitely )?(?:a |an )?(?:real )?fire\b/g, (m) => m.replace(/(?:a |an )?(?:real )?fire$/, 'sick')],
      [/\b(?:a |an )?(?:real )?fires?\b/g, 'sick'],
    ],
  },

  drugs: {
    run: PEOPLE,
    real: ['uses', 'use drugs', 'don’t use drugs'], goes: ['fails', 'fail the test', 'pass the test'],
    common: ['How common drug use is', '{} people use drugs', 'however common drug use is', 'drug use gets more common'],
    tool: 'test', rarer: 'drug use is',
    catches: ['How many drug users it catches', 'it catches {} of drug users'], slips: ['How many clean people fail it', '{} of clean people fail it'],
    twice: 'They fail twice, on two separate tests',
    topic: /\bdrugs?[- ]?(?:tests?|screen\w*)\b|\b(?:anti-?)?doping\b/,
    hear: [
      [/\b(?:anti-?)?(?:drugs?|doping)[- ]?(?:tests?|screen\w*|control)\b/g, 'test'],
      [/\bfail(?:s|ed|ing)?(?: (?:it|1|the test|a test))?\b/g, 'positive'],
      [/\b(?:clean|innocent)\b|\b(?:don't|doesn't|didn't|never) (?:use|take|took|used|dope)(?: drugs| any)?\b/g, 'healthy'],
      [/\b(?:is|are|'re|'s|am|'m) (?:a |an )?(?:drug )?(?:users?|dopers?|guilty|doping|on drugs|using)\b/g, ' are sick'],
      [/\b(?:uses?|used|using|takes?|took|taking|did|does|do|been doing) (?:drugs|them)\b|\bdop(?:ed|es|ing)\b|\bdrug users?\b/g, 'sick'],
    ],
  },

  drivers: {
    run: { one: 'driver', many: 'drivers', who: true },
    real: ['drunk', 'are drunk', 'are sober'], goes: ['fails', 'fail the test', 'pass the test'],
    common: ['How common drunk driving is', '{} drivers are drunk', 'however common drunk driving is', 'drunk driving gets more common'],
    tool: 'breath test', rarer: 'drunk driving is',
    catches: ['How many drunk drivers it catches', 'it catches {} of drunk drivers'], slips: ['How many sober drivers fail it', '{} of sober drivers fail it'],
    twice: 'They fail twice, on two separate tests',
    topic: /\bbreath(?:aly[sz]\w+|[- ]?tests?)\b/,
    hear: [
      [/\bbreath(?:aly[sz]\w+|[- ]?tests?)(?: tests?)?\b/g, 'test'],
      [/\bfail(?:s|ed|ing)?(?: (?:it|1|the test|a test))?\b|\bblows? over(?: the limit)?\b|\b(?:says?|shows?|thinks) (?:that )?(?:(?:you|i|he|she|they|someone)(?:'re|'m|'s| are| am| is)? )?(?:drunk|over(?: the limit)?)\b|\b(?:flags?|flagged|catches|caught)\b(?! (?:about |only |up to )?\d)/g, 'positive'],
      [/\b(?:sober|innocent|not drunk)\b|\b(?:didn't|did not|hasn't|haven't|never) (?:been )?(?:drink|drank|drunk|drinking)\b/g, 'healthy'],
      [/\b(?:is|are|'re|'s|am|'m) (?:actually |really )?(?:drunk|over the limit)\b/g, ' are sick'],
      [/\bdrunk(?: driv\w+)?\b|\bover the limit\b|\bbeen drinking\b/g, 'sick'],
    ],
  },
  lies: {
    run: PEOPLE,
    real: ['lying', 'are lying', 'are telling the truth'], goes: ['caught', 'set it off', 'don’t set it off'],
    common: ['How common lying is', '{} people are lying', 'however common lying is', 'lying gets more common'],
    tool: 'lie detector', rarer: 'lying is',
    catches: ['How many liars it catches', 'it catches {} of liars'], slips: ['How many honest people set it off', '{} of honest people set it off'],
    twice: 'They set it off twice, on two separate days',
    topic: /\blie[- ]detect\w+\b|\bpolygraphs?\b/,
    hear: [
      [/\blie[- ]detect\w+(?: tests?)?\b|\bpolygraphs?(?: tests?)?\b/g, 'test'],
      [/\bcalls? (?:(?:you|me|them|someone|people) )?(?:a )?liars?\b|\b(?:says?|shows?|thinks) (?:that )?(?:(?:you|i|he|she|they|someone)(?:'re|'m|'s| are| am| is)? )?(?:a )?(?:lying|liar|lied)\b|\bfail(?:s|ed)?(?: it| the test)?\b|\b(?:goes|went) off\b|\bbeeps?\b|\b(?:flags?|flagged|catches|caught)\b(?! (?:about |only |up to )?\d)/g, 'positive'],
      [/\b(?:telling the truth|honest|truthful|innocent|not lying)\b/g, 'healthy'],
      [/\b(?:is|are|'re|'s|am|'m) (?:a )?(?:lying|liars?|guilty)\b/g, ' are sick'],
      [/\b(?:lying|liars?|lied|guilty)\b/g, 'sick'],
    ],
  },

  forecast: {
    run: { one: 'day', many: 'days', prep: 'on' },
    real: ['rain', 'it rains', 'it stays dry'], goes: ['forecast', 'the forecast says rain', 'the forecast says dry'],
    question: 'on what share of them does it rain?',
    common: ['How often it rains', 'it rains on {} days', 'however often it rains', 'it rains more often'],
    tool: 'forecast', rarer: 'rain is',
    catches: ['How many rainy days it sees coming', 'it sees {} of rainy days coming'], slips: ['How often it says rain on dry days', 'it says rain on {} of dry days'],
    twice: 'Two separate forecasts both say rain',
    topic: /\b(?:forecast\w*|weather (?:apps?|reports?|man|men|channel|predict\w+)|meteorologists?)\b/,
    hear: [
      [/\b(?:rain|rainy) forecasts?\b|\bforecasts? (?:of|for) rain\b/g, 'positive'],
      [/\b(?:says?|said|predicts?|predicted|calls? for|shows?|forecasts?)(?: that)?(?: it will| it'll| it's going to)?(?: be)? (?:rain\w*|wet)\b/g, 'positive'],
      [/\b(?:stays?|be|is|will be) dry\b|\bsunny\b|\b(?:doesn't|won't|not) rain\b|\bno rain\b/g, 'healthy'],
      [/\b(?:it )?(?:will |'ll |does |is going to )?(?:actually |really )?rain(?:s|ing|y)?\b/g, 'it is sick'],
      [/\b(?:weather )?(?:forecasts?|apps?|reports?|channel|man)\b|\bweather\b|\bmeteorologists?\b/g, 'test'],
    ],
  },

  fraud: {
    run: things('payment', 'payments'),
    real: ['fraud', 'are fraud', 'are genuine'], goes: ['flagged', 'get flagged', 'go through'],
    common: ['How common fraud is', '{} payments are fraud', 'however common fraud is', 'fraud gets more common'],
    tool: 'system', rarer: 'fraud is',
    catches: ['How much fraud it catches', 'it catches {} of fraud'], slips: ['How many genuine payments it flags', 'it flags {} of genuine payments'],
    twice: 'They get flagged twice, by two separate systems',
    topic: /\bfraud\w*\b/,
    hear: [
      [/\b(?:fraud[- ])?alerts?\b/g, 'positive'],
      [/\bfraud[- ](?:detect\w+|check\w*|prevention)(?: (?:system|software|tool|model)s?)?\b|\b(?:systems?|models?|banks?)\b/g, 'test'],
      [/\b(?:flags?|flagged|blocks?|blocked|declines?|declined|catches|caught|stops?|stopped)\b(?! (?:about |only |up to )?\d)/g, 'positive'],
      [/\b(?:genuine|real|legit\w*|not fraud\w*|isn't fraud\w*)\b/g, 'healthy'],
      [/\b(?:fraud\w*|stolen|scams?)\b/g, 'sick'],
    ],
  },

  faces: {
    run: PEOPLE,
    real: ['wanted', 'are on the wanted list', 'aren’t on it'], goes: ['matched', 'get matched', 'don’t get matched'],
    common: ['How common wanted people are', '{} people are on the wanted list', 'however common wanted people are', 'wanted people get more common'],
    // Few people in a crowd are wanted, so the search starts there.
    numbers: { steps: ['1/10000', '1/1000', '1/200', '1/100', '1/50', '1/20', '1/10', '1/5', '1/2'], familiar: ['1/1000', '1/100', '1/10', '1/10000', '1/2', '1/200', '1/50', '1/20', '1/5'] },
    tool: 'camera', rarer: 'wanted people are',
    catches: ['How many wanted people it spots', 'it spots {} of wanted people'], slips: ['How many others it picks out', 'it picks out {} of everyone else'],
    twice: 'They get matched twice, by two separate cameras',
    topic: /\bfac(?:e|ial)[- ](?:recognition|recogni[sz]er|scan\w*|match\w*)\b/,
    hear: [
      [/\b(?:not|isn't|aren't) (?:actually |really )?(?:the (?:right|same|wanted) (?:one|person|man|woman|guy)|them|him|her|wanted|guilty)\b|\b(?:the wrong (?:one|person|man|woman|guy)|innocent)\b/g, 'healthy'],
      [/\b(?:have|has|got|found|caught) the (?:right|same|wanted|actual) (?:one|person|man|woman|guy|suspect)\b/g, 'are sick'],
      [/\b(?:the (?:right|same|wanted|actual) (?:one|person|man|woman|guy|suspect|face)|(?:the|a) (?:criminal|suspect|culprit)|guilty|wanted|on the (?:list|watch ?list))\b/g, 'sick'],
      [/\b(?:a |the )?fac(?:e|ial)[- ](?:recognition|recogni[sz]er|scan\w*|matching)(?: (?:system|software|camera|tool|tech\w*|ai|algorithm)s?)?\b|\b(?:cameras?|systems?|software)\b/g, 'test'],
      [/\b(?:says? (?:it's|it is|that's) (?:you|me|him|her|them|someone)|gets? matched|(?:a |the )?match(?:es|ed)?|flags?|flagged|identif(?:y|ies|ied)|recogni[sz]e[sd]?|picks? out|picked out|spots?|spotted)\b(?! (?:about |only |up to )?\d)/g, 'positive'],
      [/\b(?:it's|it is|that's|is|are|was|must be|be) (?:really |actually |definitely )?(?:him|her|them|you|me|that person)\b/g, 'it is sick'],
    ],
  },

  factory: {
    run: things('part', 'parts'),
    real: ['faulty', 'are faulty', 'are good'], goes: ['rejected', 'set off the alarm', 'pass quietly'],
    common: ['How common faulty parts are', '{} parts are faulty', 'however common faulty parts are', 'faulty parts get more common'],
    tool: 'alarm', rarer: 'faulty parts are',
    catches: ['How many faulty parts it catches', 'it catches {} of faulty parts'], slips: ['How many good parts set it off', '{} of good parts set it off'],
    twice: 'They set it off twice, on two separate checks',
    topic: /\bfaulty\b|\bdefect\w*\b|\bfactory\b/,
    hear: [
      [/\balarms are (?:real|true|genuine|right)\b/g, 'positives are sick'], [/\balarms are (?:false|wrong|mistakes?)\b/g, 'positives are healthy'],
      [/\b(?:goes|go|went) off\b|\bsets? (?:it|the alarm) off\b|\bsets? off the alarm\b|\brings\b|\b(?:flags?|flagged|rejects?|rejected)\b(?! (?:about |only |up to )?\d)/g, 'positive'],
      [/\b(?:alarms?|scanners?|inspections?|inspectors?|checks?|cameras?|machines?)\b/g, 'test'],
      [/\b(?:good|not (?:faulty|defective))\b(?= parts?| 1)/g, 'healthy'],
      [/\b(?:faulty|defect\w*|broken|bad)\b/g, 'sick'],
    ],
  },
};
