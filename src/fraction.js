// Exact fractions on BigInt. The engine never touches a float: percentages are
// only turned into decimals at the very end, when they are shown to a person.

const abs = (x) => (x < 0n ? -x : x);
const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };

export class Fraction {
  // Always in lowest terms. `lowest` is for results that already are.
  constructor(n, d = 1n, lowest = false) {
    if (d === 0n) throw new RangeError('division by zero');
    if (d < 0n) { n = -n; d = -d; }
    const g = lowest ? 1n : gcd(abs(n), d) || 1n;
    this.n = g === 1n ? n : n / g;
    this.d = g === 1n ? d : d / g;
    Object.freeze(this);
  }

  // Reads 3, 3n, "3", "0.25", "90%", "0.1%", "1/10" and "1 in 10".
  static of(x) {
    if (x instanceof Fraction) return x;
    if (typeof x === 'bigint') return new Fraction(x);
    if (typeof x === 'number') {
      if (Number.isInteger(x)) return new Fraction(BigInt(x));
      return Fraction.of(String(x));
    }
    const s = String(x).trim();
    let m;
    if ((m = /^(-?\d+)\s*(?:\/|in)\s*(\d+)$/.exec(s))) return new Fraction(BigInt(m[1]), BigInt(m[2]));
    if ((m = /^(-?)(\d+)(?:\.(\d+))?(%?)$/.exec(s))) {
      const decimals = m[3] ?? '';
      const n = BigInt(m[2] + decimals) * (m[1] ? -1n : 1n);
      return new Fraction(n, 10n ** BigInt(decimals.length) * (m[4] ? 100n : 1n));
    }
    throw new SyntaxError(`not a number: ${s}`);
  }

  // Two fractions in lowest terms can only cancel in a few places, and checking
  // just those keeps the numbers being compared small (Knuth, volume 2, 4.5.1).
  plus(o) {
    const g = gcd(this.d, o.d);
    if (g === 1n) return new Fraction(this.n * o.d + o.n * this.d, this.d * o.d, true);
    const top = this.n * (o.d / g) + o.n * (this.d / g), h = gcd(abs(top), g);
    return new Fraction(top / h, (this.d / g) * (o.d / h), true);
  }
  times(o) {
    if (!this.n || !o.n) return new Fraction(0n);
    const g = gcd(abs(this.n), o.d), h = gcd(abs(o.n), this.d);
    return new Fraction((this.n / g) * (o.n / h), (this.d / h) * (o.d / g), true);
  }
  negative() { return new Fraction(-this.n, this.d, true); }
  minus(o)   { return this.plus(o.negative()); }
  over(o)    { return this.times(new Fraction(o.d, o.n, true)); }
  abs()      { return this.n < 0n ? this.negative() : this; }

  compare(o) { const x = this.n * o.d - o.n * this.d; return x < 0n ? -1 : x > 0n ? 1 : 0; }
  equals(o)  { return this.n === o.n && this.d === o.d; }
  lt(o) { return this.compare(o) < 0; }
  gt(o) { return this.compare(o) > 0; }

  get isWhole() { return this.d === 1n; }
  toNumber() { return Number((this.n * 10n ** 18n) / this.d) / 1e18; }
  toString() { return this.d === 1n ? `${this.n}` : `${this.n}/${this.d}`; }
}

export const F = Fraction.of;
export const ZERO = F(0);
export const ONE = F(1);
export const HALF = F('1/2');
