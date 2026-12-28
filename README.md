# Where It Breaks

**Right answers hide wrong ideas. Type a rule you believe, and exact code finds the nearest case that breaks it.**

[Try it](https://jmk-vineetarora.github.io/where-it-breaks/) · [How it's checked](https://jmk-vineetarora.github.io/where-it-breaks/checks.html) · Built for ConstructEd 2026

![A rule, its story, and the map of every case it covers: blue where it holds, red where it breaks](docs/3-every-case.png)

Half the people on a ward have a disease. A test for it is right 90% of the time. One of them tests positive. How likely is it that they have the disease?

90%. You can get that right with the rule "a 90% test means 90%", and a quiz would stop there. But when 1 person in 10 is sick, the same rule says 90% and the truth is 50%.

An answer is one case. An idea is a rule about every case. This tests the rule.

## What happens

1. You write what you believe, in your own words.
2. It becomes a short story in four kinds of step. The step that changes answers is yellow, and you tick it before anything runs.
3. Code runs the story in every case on the rule's map and picks the simplest one that breaks it. You predict, then watch it counted out in people.
4. You see every case at once, and choose: claim less, change the rule, or say the story is wrong.
5. If your rule holds everywhere you claim, you see the nearest case you left out.

![Five versions of one idea, each with its own small map](docs/4-how-your-idea-changed.png)

## The story language

```
pick sick chance prev
pick positive chance right if sick else 1 - right
keep positive
ask sick
```

`pick` makes something happen by chance, `count` does it many times, `keep` throws away every run where something is false, and `ask` is the question. A name no step sets, like `prev`, is a number the search is free to move. Most mistakes about chance live in the `keep` line, so it is never left implicit.

The English on the page is printed from this program. What you tick is what runs.

## No AI inside

- **The engine** ([`src/language.js`](src/language.js)) goes through every way a story can go and adds the chances up as exact fractions. It never samples.
- **The search** ([`src/search.js`](src/search.js)) walks a ladder of familiar numbers and three kinds of one-step change to the story, then ranks what breaks. It isn't told any famous counterexamples. Dropping one word from the Monty Hall story is how it finds that "50-50" is exactly right for a host who doesn't know where the car is.
- **The reader** ([`src/reader.js`](src/reader.js)) turns a sentence into a story with plain patterns. If it isn't sure what is being claimed, it says so and offers rules like it.

## How it's checked

| Question | Check | Result |
|---|---|---|
| Does the engine get known problems right? | 37 classic problems against their published answers | All agree |
| Is the engine right in general? | A second engine in Python, written separately, on 25,000 random stories | No disagreements |
| Is the nearest break the nearest? | Every case judged again the slow way, for about 1,200 random claims over 20 rules, new ones every run | Right every time |
| Can it read what people write? | 40 sentences from 40 public pages, labelled before its first run | 22 read correctly, 15 declined, 3 misread |

The reader has been improved since with what it missed, so running those 40 again would prove nothing. The first two checks and their sources are on [the checks page](https://jmk-vineetarora.github.io/where-it-breaks/checks.html), running in your browser.

**Not shown:** that people learn more from it. No learner study has been run. The checks page says what a fair one would need.

```
npm test                                   # everything except the second engine
python3 reference/crosscheck.py 25000      # the two engines against each other
node reference/score.mjs                   # the 40 sentences, with the reader as it was
```

Node 22 and Python 3 are enough. There is nothing to install.

## Run it

```
npm start
```

Then open http://localhost:8000. It's plain HTML, CSS and JavaScript with no build step, so any static host will do. Tested in Chrome, Firefox and Safari's engine, at laptop and phone sizes.

To send a class a link that opens on one rule, add it to the address:

```
https://jmk-vineetarora.github.io/where-it-breaks/?rule=If%20something%20has%20a%201%20in%2010%20chance%2C%20ten%20tries%20will%20get%20it.
```

## Where things are

```
src/language.js    the story language and the exact engine
src/claims.js      what a rule says, and when it counts as broken
src/search.js      the search for the nearest break
src/stories.js     the stories it ships with
src/detectors.js   the same story in other places: essays, spam, breath tests, face recognition
src/reader.js      turns a sentence into a story and a claim
src/rewrite.js     reads the next version, which leans on the story already there
src/offers.js      what to offer when a sentence can't be read
src/app.js         the flow, with src/ui for the map and the crowd
reference/         the second engine, the comparison, and the reader as it was first scored
data/              the classics, the collected sentences, and the results
```

## Limits

- It covers chance: things picked, things counted, and what you find out along the way. Not causes, not averages.
- "It holds" means it held in every case on the map. It isn't a proof about the numbers in between.
- A rule with a number in it breaks when it's more than 5 points off.

## Credits

Showing chances as whole people is Gerd Gigerenzer and Ulrich Hoffrage's natural frequencies. The sentences in `data/held-out.json` belong to the pages they're linked to. Fonts: CMU Serif, Atkinson Hyperlegible Next and Atkinson Hyperlegible Mono, under the Open Font License.

I built this with Claude, which wrote the code. It's MIT licensed.
