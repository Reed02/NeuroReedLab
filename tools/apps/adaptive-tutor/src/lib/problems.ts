import type { Problem } from "@/types/session";

function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

// Reads "12", "-3.5" or "3/4". Returns null for anything else.
function toNumber(s: string): number | null {
  const t = s.replace(/^x=/, "").replace(/^\$/, "");
  if (/^[-+]?\d*\.?\d+$/.test(t)) return parseFloat(t);
  const f = t.match(/^([-+]?\d+)\/(\d+)$/);
  return f && +f[2] !== 0 ? +f[1] / +f[2] : null;
}

// Answer matching: trim whitespace, allow minor variations
export function checkAnswer(userAnswer: string, correct: string): boolean {
  const normalize = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "")
      .replace(/\^2/g, "²")
      .replace(/−/g, "-")
      .replace(/[,_]/g, "");

  const u = normalize(userAnswer);
  const c = normalize(correct);

  if (u === c) return true;

  // Compare as numbers, so 0.75, 3/4 and 6/8 all match
  const un = toNumber(u);
  const cn = toNumber(c);
  if (un !== null && cn !== null) return Math.abs(un - cn) < 0.005;

  // Two answers in either order, like "2, 3" for "x=2 or x=3"
  const list = (t: string) => t.match(/-?\d+(\.\d+)?/g)?.map(Number).sort((x, y) => x - y);
  if (correct.includes(" or ")) {
    const ul = list(userAnswer);
    const cl = list(correct);
    return !!ul && !!cl && ul.length === cl.length && ul.every((v, i) => v === cl[i]);
  }

  return false;
}

export const PROBLEMS: Problem[] = [
  // ── Arithmetic ────────────────────────────────────────────────────────
  {
    id: uid(),
    topic: "arithmetic",
    difficulty: 1,
    question: "What is 12 + 19?",
    answer: "31",
    hint: "Add the ones first: 2 + 9 = 11. Carry the 1.",
  },
  {
    id: uid(),
    topic: "arithmetic",
    difficulty: 1,
    question: "What is 8 × 7?",
    answer: "56",
    hint: "Think of it as 8 groups of 7, or use the 7 times table.",
  },
  {
    id: uid(),
    topic: "arithmetic",
    difficulty: 2,
    question: "What is 144 ÷ 12?",
    answer: "12",
    hint: "How many 12s fit into 144? Think of your 12 times table.",
  },
  {
    id: uid(),
    topic: "arithmetic",
    difficulty: 2,
    question: "What is 15% of 200?",
    answer: "30",
    hint: "Find 10% first (= 20), then add half of that.",
  },
  {
    id: uid(),
    topic: "arithmetic",
    difficulty: 3,
    question: "What is 2³ × 5²?",
    answer: "200",
    hint: "2³ = 8 and 5² = 25. Now multiply.",
  },

  // ── Fractions ─────────────────────────────────────────────────────────
  {
    id: uid(),
    topic: "fractions",
    difficulty: 1,
    question: "What is 1/2 + 1/4?",
    answer: "3/4",
    hint: "Convert 1/2 to 2/4 so the denominators match.",
  },
  {
    id: uid(),
    topic: "fractions",
    difficulty: 2,
    question: "Simplify: 18/24",
    answer: "3/4",
    hint: "Find the GCF of 18 and 24, then divide both by it.",
  },
  {
    id: uid(),
    topic: "fractions",
    difficulty: 2,
    question: "What is 2/3 × 3/5?",
    answer: "2/5",
    hint: "Multiply numerators, then denominators. Simplify if needed.",
  },
  {
    id: uid(),
    topic: "fractions",
    difficulty: 3,
    question: "What is 3/4 ÷ 1/2?",
    answer: "3/2",
    hint: 'Dividing by a fraction = multiplying by its reciprocal. Flip 1/2 to 2/1.',
  },

  // ── Algebra ───────────────────────────────────────────────────────────
  {
    id: uid(),
    topic: "algebra",
    difficulty: 2,
    question: "Solve for x:  x + 7 = 15",
    answer: "8",
    hint: "Subtract 7 from both sides.",
  },
  {
    id: uid(),
    topic: "algebra",
    difficulty: 2,
    question: "Solve for x:  3x = 27",
    answer: "9",
    hint: "Divide both sides by 3.",
  },
  {
    id: uid(),
    topic: "algebra",
    difficulty: 3,
    question: "Solve for x:  2x − 5 = 11",
    answer: "8",
    hint: "Add 5 to both sides first, then divide by 2.",
  },
  {
    id: uid(),
    topic: "algebra",
    difficulty: 3,
    question: "Expand:  (x + 3)(x + 2)",
    answer: "x²+5x+6",
    hint: "Use FOIL: First, Outer, Inner, Last.",
  },
  {
    id: uid(),
    topic: "algebra",
    difficulty: 4,
    question: "Solve for x:  x² − 5x + 6 = 0",
    answer: "x=2 or x=3",
    hint: "Factor into (x − ?)(x − ?) = 0. What two numbers multiply to 6 and add to −5?",
  },
  {
    id: uid(),
    topic: "algebra",
    difficulty: 4,
    question: "If f(x) = 2x² − 3, what is f(4)?",
    answer: "29",
    hint: "Substitute x = 4: 2(4²) − 3.",
  },

  // ── Geometry ──────────────────────────────────────────────────────────
  {
    id: uid(),
    topic: "geometry",
    difficulty: 2,
    question: "What is the area of a rectangle with width 6 and height 9?",
    answer: "54",
    hint: "Area of a rectangle = width × height.",
  },
  {
    id: uid(),
    topic: "geometry",
    difficulty: 3,
    question: "A right triangle has legs 3 and 4. What is the hypotenuse?",
    answer: "5",
    hint: "Use the Pythagorean theorem: a² + b² = c².",
  },
  {
    id: uid(),
    topic: "geometry",
    difficulty: 3,
    question: "What is the circumference of a circle with radius 7? (use π ≈ 3.14)",
    answer: "43.96",
    hint: "Circumference = 2πr.",
  },

  // ── Word problems ─────────────────────────────────────────────────────
  {
    id: uid(),
    topic: "word problems",
    difficulty: 2,
    question:
      "A train travels 180 km in 3 hours. What is its average speed in km/h?",
    answer: "60",
    hint: "Speed = distance ÷ time.",
  },
  {
    id: uid(),
    topic: "word problems",
    difficulty: 3,
    question:
      "A shirt costs $40. It's discounted by 25%. What is the sale price?",
    answer: "30",
    hint: "25% of $40 = $10. Subtract the discount.",
  },
];

// ─── Generated problems ──────────────────────────────────────────────────────
// The list above only has about 20 problems, so new ones are made as needed.

const int = (lo: number, hi: number) => lo + Math.floor(Math.random() * (hi - lo + 1));
const pick = <T,>(a: T[]): T => a[int(0, a.length - 1)];
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const frac = (n: number, d: number) => {
  const g = gcd(Math.abs(n), d);
  return d / g === 1 ? String(n / g) : `${n / g}/${d / g}`;
};
type Draft = Omit<Problem, "id" | "difficulty">;

const MAKERS: Record<number, (() => Draft)[]> = {
  1: [
    () => { const a = int(11, 49), b = int(11, 49); return { topic: "arithmetic", question: `What is ${a} + ${b}?`, answer: String(a + b), hint: "Add the tens, then add the ones." }; },
    () => { const a = int(3, 9), b = int(3, 9); return { topic: "arithmetic", question: `What is ${a} × ${b}?`, answer: String(a * b), hint: `Think of ${a} groups of ${b}.` }; },
  ],
  2: [
    () => { const a = int(2, 12), b = int(3, 12); return { topic: "arithmetic", question: `What is ${a * b} ÷ ${b}?`, answer: String(a), hint: `How many ${b}s fit into ${a * b}?` }; },
    () => { const x = int(2, 15), b = int(2, 20); return { topic: "algebra", question: `Solve for x:  x + ${b} = ${x + b}`, answer: String(x), hint: `Subtract ${b} from both sides.` }; },
    () => { const p = pick([10, 20, 25, 50]), n = int(2, 12) * 20; return { topic: "arithmetic", question: `What is ${p}% of ${n}?`, answer: String((p * n) / 100), hint: "Find 10% first, or turn the percent into a fraction." }; },
  ],
  3: [
    () => { const x = int(2, 12), a = int(2, 9), b = int(1, 15); return { topic: "algebra", question: `Solve for x:  ${a}x + ${b} = ${a * x + b}`, answer: String(x), hint: `Subtract ${b} first, then divide by ${a}.` }; },
    () => { const b = pick([2, 3, 4, 5]), d = pick([6, 8, 9, 10]), a = int(1, b - 1), c = int(1, d - 1); return { topic: "fractions", question: `What is ${a}/${b} + ${c}/${d}?`, answer: frac(a * d + c * b, b * d), hint: "Find a common denominator first." }; },
    () => { const t = pick([[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17]]); return { topic: "geometry", question: `A right triangle has legs ${t[0]} and ${t[1]}. What is the hypotenuse?`, answer: String(t[2]), hint: "a² + b² = c²" }; },
  ],
  4: [
    () => { const a = int(2, 5), b = int(1, 9), x = int(2, 6); return { topic: "algebra", question: `If f(x) = ${a}x² − ${b}, what is f(${x})?`, answer: String(a * x * x - b), hint: `Square ${x} first.` }; },
    () => { const x = int(2, 9), c = int(2, 5), a = c + int(1, 5), b = int(1, 12); return { topic: "algebra", question: `Solve for x:  ${a}x − ${b} = ${c}x + ${(a - c) * x - b}`, answer: String(x), hint: "Move the x terms to one side." }; },
    () => { let p = int(1, 6), q = int(2, 8); if (p === q) q++; return { topic: "algebra", question: `Solve for x:  x² − ${p + q}x + ${p * q} = 0`, answer: `x=${p} or x=${q}`, hint: `Find two numbers that multiply to ${p * q} and add to ${p + q}. Give both answers.` }; },
  ],
  5: [
    () => { const b = pick([2, 3, 5]), n = int(3, b === 2 ? 8 : 4); return { topic: "logarithms", question: `What is log base ${b} of ${b ** n}?`, answer: String(n), hint: `${b} to what power gives ${b ** n}?` }; },
    () => { const x = int(2, 7), y = int(1, 7); return { topic: "algebra", question: `If x + y = ${x + y} and 2x − y = ${2 * x - y}, what is x?`, answer: String(x), hint: "Add the two equations together." }; },
    () => { const a = int(2, 6), n = int(2, 4), x = int(1, 3); return { topic: "calculus", question: `If f(x) = ${a}x^${n}, what is f′(${x})?`, answer: String(a * n * x ** (n - 1)), hint: "Bring the power down, then lower it by one." }; },
  ],
};

export function makeProblem(level: number): Problem {
  const l = Math.min(5, Math.max(1, Math.round(level))) as Problem["difficulty"];
  return { id: uid(), difficulty: l, ...pick(MAKERS[l])() };
}

export function getProblem(level: number, seen: string[] = []): Problem {
  const bank = PROBLEMS.filter((p) => p.difficulty === level && !seen.includes(p.id));
  return bank.length > 0 && Math.random() < 0.3 ? pick(bank) : makeProblem(level);
}
