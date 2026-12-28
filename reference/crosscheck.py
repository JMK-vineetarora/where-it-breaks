"""Makes up random stories and checks that the two engines give the same exact
fraction for each. Writes what it found to data/crosscheck.json.

    python3 reference/crosscheck.py [how many] [seed]
"""
import json
import random
import subprocess
import sys
import time
from datetime import date
from pathlib import Path

from engine import Bad, answer

ROOT = Path(__file__).resolve().parent.parent
FRACTIONS = ["1/2", "1/3", "1/10", "9/10", "2/7", "1/100", "99/100", "3/8", "5%", "62%", "0.25"]
THINGS = ["gold", "silver", "red", "blue", "goat"]


def make(rng):
    """One random story that uses every form the language has, sooner or later."""
    params = {f"p{i}": rng.choice(["1/2", "1/7", "9/10", "1/1000", "13/20"]) for i in range(rng.randint(0, 2))}
    flags, numbers, things, lines = [], [], [], []
    listed = []

    def condition(depth=0):
        options = [lambda f=f: rng.choice([f, f"not {f}"]) for f in flags]
        options += [lambda n=n: f"{n} {rng.choice(['==', '!=', '<', '>', '<=', '>='])} {rng.randint(0, 4)}" for n in numbers]
        options += [lambda t=t: f"{t} {rng.choice(['==', '!='])} {rng.choice(listed if rng.random() < 0.97 else THINGS)}" for t in things]
        if len(numbers) > 1:
            options.append(lambda: "{} {} {}".format(*(lambda a, b: (a, rng.choice(["==", "!=", "<", ">="]), b))(*rng.sample(numbers, 2))))
            options.append(lambda: "{} + {} >= {}".format(*rng.sample(numbers, 2), rng.randint(2, 7)))
        text = rng.choice(options)()
        if depth < 2 and rng.random() < 0.35:
            text = f"({text}) {rng.choice(['and', 'or'])} ({condition(depth + 1)})"
        return text

    def chance():
        plain = [rng.choice(FRACTIONS)] + [q for p in params for q in (p, f"1 - {p}", f"{p} * {rng.choice(FRACTIONS)}", f"{p} ^ {rng.randint(0, 4)}", f"1 - (1 - {p}) ^ {rng.randint(0, 4)}")]
        a = rng.choice(plain)
        if (flags or numbers or things) and rng.random() < 0.5:
            return f"{a} if {condition()} else {rng.choice(plain)}"
        return a

    for i in range(rng.randint(2, 6)):
        kind = rng.random()
        name = f"v{i}"
        if kind < 0.34:
            lines.append(f"pick {name} chance {chance()}")
            flags.append(name)
        elif kind < 0.6:
            tail = ""
            if numbers and rng.random() < 0.6:
                tail = " avoiding " + ", ".join(rng.sample(numbers, rng.randint(1, min(2, len(numbers)))))
            lines.append(f"pick {name} from {rng.randint(1, 5)}{tail}{' lowest' if rng.random() < 0.15 else ''}")
            numbers.append(name)
        elif kind < 0.7:
            chosen = [rng.choice(THINGS[:3]) for _ in range(rng.randint(1, 4))]
            lines.append(f"pick {name} from {{{', '.join(chosen)}}}")
            listed += chosen
            things.append(name)
        elif kind < 0.84:
            lines.append(f"count {name} in {rng.randint(0, 6)} tries chance {chance()}")
            numbers.append(name)
        elif kind < 0.92:
            lines.append(f"count {name} different in {rng.randint(1, 5)} picks from {rng.randint(1, 6)}")
            numbers.append(name)
        elif flags or numbers or things:
            lines.append(f"keep {condition()}")
    if not (flags or numbers or things):
        lines.append("pick v chance 1/2")
        flags.append("v")
    if rng.random() < 0.7:
        lines.append(f"keep {condition()}")
    lines.append(f"ask {condition()}")
    return "\n".join(lines), params


def main():
    how_many = int(sys.argv[1]) if len(sys.argv) > 1 else 10000
    seed = int(sys.argv[2]) if len(sys.argv) > 2 else 2026
    rng = random.Random(seed)
    stories = [make(rng) for _ in range(how_many)]
    started = time.time()
    first = json.loads(subprocess.run(["node", str(ROOT / "reference" / "run.mjs")], capture_output=True, text=True, check=True,
                                      input=json.dumps([{"program": p, "params": q} for p, q in stories])).stdout)
    tally = {"answered": 0, "nothing kept": 0, "refused": 0}
    wrong = []
    for (program, params), theirs in zip(stories, first):
        try:
            a = answer(program, **params)
            ours = "nothing kept" if a is None else str(a)
        except (Bad, ZeroDivisionError):
            ours = "refused"
        if ours != theirs:
            wrong.append((program, params, theirs, ours))
        tally[ours if ours in tally else "answered"] += 1
    for program, params, theirs, ours in wrong[:5]:
        print(f"--- they disagree: first engine {theirs}, second engine {ours}\n{program}\n{params}")
    print(f"{how_many} random stories, {len(wrong)} disagreements, {time.time() - started:.1f}s")
    print(tally)
    # The checks page shows the biggest run so far, so a quick one doesn't replace it.
    saved = ROOT / "data" / "crosscheck.json"
    if not wrong and (not saved.exists() or how_many >= json.loads(saved.read_text())["stories"]):
        saved.write_text(json.dumps({"stories": how_many, "disagreements": 0, "seed": seed, **tally, "date": str(date.today())}, indent=1) + "\n")
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
