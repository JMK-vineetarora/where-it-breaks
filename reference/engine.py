"""A second engine for the story language, written separately from src/language.js.

It shares nothing with the first but the text of a story, and gets its answers a
different way: it walks each story as a tree instead of keeping a list of worlds,
builds counts by adding one try at a time instead of using binomial coefficients,
and gets "how many different" by inclusion and exclusion. Python 3, no packages.

    python3 reference/engine.py            runs one example
    python3 reference/crosscheck.py        compares the two engines
"""
import ast
import operator
import re
from fractions import Fraction
from functools import lru_cache
from math import comb

NAME = r"[A-Za-z_]\w*"
SHAPES = [
    ("chance", re.compile(rf"^pick ({NAME}) chance (.+)$")),
    ("things", re.compile(rf"^pick ({NAME}) from \{{([^}}]*)\}}(?: avoiding ([\w, ]+?))?( lowest)?$")),
    ("range", re.compile(rf"^pick ({NAME}) from (.+?)(?: avoiding ([\w, ]+?))?( lowest)?$")),
    ("different", re.compile(rf"^count ({NAME}) different in (.+) picks from (.+)$")),
    ("tries", re.compile(rf"^count ({NAME}) in (.+) tries chance (.+)$")),
    ("keep", re.compile(r"^keep (?:only )?(.+)$")),
    ("ask", re.compile(r"^ask (.+)$")),
]
COMPARE = {ast.Eq: operator.eq, ast.NotEq: operator.ne, ast.Lt: operator.lt, ast.LtE: operator.le, ast.Gt: operator.gt, ast.GtE: operator.ge}
ARITHMETIC = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv}


class Bad(Exception):
    pass


@lru_cache(maxsize=4096)
def formula(text):
    """An expression is Python's own syntax once percentages and powers are spelled its way."""
    return ast.parse(re.sub(r"(\d+(?:\.\d+)?)%", r"(\1/100)", text.strip()).replace("^", "**"), mode="eval").body


def value(node, state):
    if isinstance(node, ast.Constant):
        return Fraction(str(node.value))
    if isinstance(node, ast.Name):
        return state.get(node.id, node.id)
    if isinstance(node, ast.IfExp):
        return value(node.body if value(node.test, state) is True else node.orelse, state)
    if isinstance(node, ast.BoolOp):
        parts = (value(v, state) for v in node.values)
        return all(parts) if isinstance(node.op, ast.And) else any(parts)
    if isinstance(node, ast.UnaryOp):
        inner = value(node.operand, state)
        return (not inner) if isinstance(node.op, ast.Not) else -inner
    if isinstance(node, ast.BinOp):
        right = value(node.right, state)
        if isinstance(node.op, ast.Div) and right == 0:
            raise Bad("division by zero")
        if isinstance(node.op, ast.Pow):
            if right != int(right) or not 0 <= right <= 1000:
                raise Bad("a power that isn't a whole number up to 1000")
            return Fraction(value(node.left, state)) ** int(right)
        return ARITHMETIC[type(node.op)](Fraction(value(node.left, state)), Fraction(right))
    if isinstance(node, ast.Compare) and len(node.ops) == 1:
        return COMPARE[type(node.ops[0])](value(node.left, state), value(node.comparators[0], state))
    raise Bad(f"can't evaluate {ast.dump(node)}")


def read(program):
    steps = []
    for line in program.strip().splitlines():
        line = line.split("#")[0].strip()
        if not line:
            continue
        for kind, shape in SHAPES:
            found = shape.match(line)
            if found:
                steps.append((kind, found.groups()))
                break
        else:
            raise Bad(f"can't read: {line}")
    return steps


def check(steps, params):
    """Every name has to mean something: a pick made earlier, a thing that is
    listed, or a parameter with a value. A stray name is refused, not guessed at."""
    listed = {t.strip() for kind, parts in steps if kind == "things" for t in parts[1].split(",")}
    known = set(params) | listed
    for kind, parts in steps:
        texts = {"chance": parts[1:2], "range": parts[1:2], "tries": parts[1:3], "different": parts[1:3], "keep": parts[:1], "ask": parts[:1]}.get(kind, ())
        for text in texts:
            for node in ast.walk(formula(text)):
                if isinstance(node, ast.Name) and node.id not in known:
                    raise Bad(f"nothing here is called {node.id}")
        if kind not in ("keep", "ask"):
            known.add(parts[0])


def branches(kind, parts, state):
    """Every way one step can go, as (chance, value) pairs."""
    if kind == "chance":
        p = value(formula(parts[1]), state)
        if not 0 <= p <= 1:
            raise Bad("a chance outside 0 to 1")
        return [(p, True), (1 - p, False)]
    if kind in ("things", "range"):
        if kind == "things":
            options = [Fraction(x) if x[0].isdigit() else x for x in (t.strip() for t in parts[1].split(","))]
        else:
            n = value(formula(parts[1]), state)
            if n.denominator != 1:
                raise Bad("not a whole number")
            options = [Fraction(i) for i in range(1, int(n) + 1)]
        taken = [state[a.strip()] for a in (parts[2] or "").split(",") if a.strip()]
        options = [o for o in options if o not in taken]
        if not options:
            raise Bad("nothing left to pick")
        if parts[3]:
            options = options[:1]
        return [(Fraction(1, len(options)), o) for o in options]
    if kind == "tries":
        n, p = value(formula(parts[1]), state), value(formula(parts[2]), state)
        table = [Fraction(1)]
        for _ in range(int(n)):  # one more try at a time
            table = [(table[k] * (1 - p) if k < len(table) else 0) + (table[k - 1] * p if k else 0) for k in range(len(table) + 1)]
        return [(w, Fraction(k)) for k, w in enumerate(table)]
    if kind == "different":
        n, m = int(value(formula(parts[1]), state)), int(value(formula(parts[2]), state))
        exactly = lambda k: comb(m, k) * sum((-1) ** j * comb(k, j) * (k - j) ** n for j in range(k + 1))
        return [(Fraction(exactly(k), m ** n), Fraction(k)) for k in range(0 if n == 0 else 1, min(n, m) + 1)]
    raise Bad(kind)


def answer(program, **params):
    """The exact chance the story asks about, or None if nothing is ever kept."""
    steps = read(program)
    check(steps, params)
    kept = yes = Fraction(0)

    def walk(i, chance, state):
        nonlocal kept, yes
        kind, parts = steps[i]
        if kind == "ask":
            kept += chance
            if value(formula(parts[0]), state) is True:
                yes += chance
            return
        if kind == "keep":
            if value(formula(parts[0]), state) is True:
                walk(i + 1, chance, state)
            return
        for p, v in branches(kind, parts, state):
            if p:
                walk(i + 1, chance * p, {**state, parts[0]: v})

    walk(0, Fraction(1), {k: Fraction(str(v)) for k, v in params.items()})
    return yes / kept if kept else None


if __name__ == "__main__":
    story = """
    pick sick chance prev
    pick positive chance right if sick else 1 - right
    keep positive
    ask sick
    """
    for prev in ("1/2", "1/10", "1/100"):
        print(f"1 in {Fraction(1) / Fraction(prev)} sick, a 90% test: a positive is right {answer(story, prev=prev, right='9/10')} of the time")
