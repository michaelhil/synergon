// A check of the viewing check: one guideline as data. It lives as one fenced TOML block on a wiki page
// (wiki/85-standards/checks/<id>.md), is parsed and validated here, and is applied to measured eyes here.
//
//   checkBlock(markdown)            the TOML text of the page's one block (the caller parses it: this file has no parser)
//   validateCheck(table, id?)       the parsed block as a Check; throws with the reason on anything missing, unknown or
//                                   inconsistent (a closed field list: a misspelt key is an error, not ignored), and
//                                   when the block does not meet its own worked examples
//   runExample(check, example)      a block's worked example through the same measure and words as a real pair
//   chooseVariant(check, seats, asked)   the variant asked for, else the one the block's own rule picks for the number
//                                   of seats, else its first
//   judge(...)                      one measured eye: value, word, flip distance, and "too close to call" when the flip
//                                   distance is inside the model range
//   summarise(values, ...)          the finding's word (worst first) from its values
//
// Limits are inclusive and compared unrounded (measures.ts wordOf). Every check of this release is a draft: `state`
// must be "draft" and `accepted` empty; nobody has accepted a page yet, and a builder must not.
import { flip, measure, MEASURES, wordOf, type Band, type Limits, type Measured, type MeasureKind, type Subject, type V3, type Word } from "./measures.ts";

export const TARGET_KINDS = ["own display", "group-view display"] as const;
export type TargetKind = typeof TARGET_KINDS[number];
export const STRENGTHS = ["shall", "should", "may"] as const;
export const SEAT_RULES = ["one seat", "several seats"] as const;
export interface CheckVariant { name: string; when: string; chosen_when?: typeof SEAT_RULES[number]; limits: Limits }
export interface CheckExample { variant: string; eye: V3; target: V3; axis?: V3; normal?: V3; size?: [number, number]; expect: Word; value?: number }
export interface Check {
  id: string; title: string; edition: string; edition_read: string; source: string; clause: string;
  /** the word of the source sentence, copied */
  strength: typeof STRENGTHS[number];
  /** where the numbers stand in the source (the guideline itself, or its additional information) */
  numbers_from: string;
  /** what the criterion itself asks, when that is less than the numbers suggest */
  criterion?: string;
  /** the source's own codes for where it took the guideline from */
  upstream: string[];
  text: "paraphrase only";
  state: "draft"; accepted: [];
  target: TargetKind; measure: MeasureKind;
  /** what the value is measured from, in words (the source's, and Synergon's choice where the source leaves it open) */
  reference: string; target_point: string; posture_from: string;
  /** a condition of the guideline that only a person can state; the reply records it as assumed */
  condition?: string;
  /** what is reported beside the value without a limit */
  also?: string;
  variants: CheckVariant[]; examples: CheckExample[];
}

const STRINGS = ["id", "title", "edition", "edition_read", "source", "clause", "strength", "numbers_from", "text", "state", "target", "measure", "reference", "target_point", "posture_from"] as const;
const OPTIONAL = ["criterion", "condition", "also"] as const;
const KEYS = new Set<string>([...STRINGS, ...OPTIONAL, "upstream", "accepted", "variants", "examples"]);
const VARIANT_KEYS = new Set(["name", "when", "chosen_when", "min", "max", "preferred_min", "preferred_max"]);
const EXAMPLE_KEYS = new Set(["variant", "eye", "target", "axis", "normal", "size", "expect", "value"]);
const BLOCK = /^\x60\x60\x60toml\s*\n([\s\S]*?)^\x60\x60\x60[ \t]*$/gm;
const plain = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && /\S/.test(v) && v.length <= 400;
const numbers = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(x => typeof x === "number" && Number.isFinite(x));

/** The TOML text of a check page's one fenced block. */
export function checkBlock(markdown: string, id?: string): string {
  const blocks = [...markdown.matchAll(BLOCK)];
  if (blocks.length !== 1) throw new Error("check " + (id ?? "page") + ": a check page holds exactly one fenced toml block, found " + blocks.length);
  return blocks[0]![1]!;
}
/** A parsed block as a Check. `id`: the id the page's file name gives it. */
export function validateCheck(raw: unknown, id?: string): Check {
  const fail = (why: string): never => { throw new Error("check " + (id ?? "page") + ": " + why); };
  if (!plain(raw)) return fail("its block is not a table");
  const r = raw;
  const unknown = Object.keys(r).filter(k => !KEYS.has(k));
  if (unknown.length) fail("unknown key " + unknown.join(", "));
  for (const k of STRINGS) if (!text(r[k])) fail("'" + k + "' is missing or not text");
  for (const k of OPTIONAL) if (r[k] !== undefined && !text(r[k])) fail("'" + k + "' is not text");
  if (!/^[a-z0-9][a-z0-9.-]{0,99}$/.test(r.id as string)) fail("'id' is not a check id");
  if (id !== undefined && r.id !== id) fail("its block's id is " + String(r.id));
  if (!(r.id as string).endsWith("." + r.clause)) fail("its id does not end with its clause");
  if (!(STRENGTHS as readonly string[]).includes(r.strength as string)) fail("'strength' is one of " + STRENGTHS.join(", "));
  if (!(r.source as string).startsWith("https://")) fail("'source' is an https address");
  if (r.text !== "paraphrase only") fail("'text' must be \"paraphrase only\": a check page holds no source text");
  // nobody can accept a check in this release (no sign-in, and a builder must not mark its own work)
  if (r.state !== "draft") fail("'state' must be \"draft\"");
  if (!Array.isArray(r.accepted) || r.accepted.length) fail("'accepted' must be an empty list: no check is accepted by a person yet");
  if (!(TARGET_KINDS as readonly string[]).includes(r.target as string)) fail("'target' is one of " + TARGET_KINDS.join(", "));
  if (!(MEASURES as readonly string[]).includes(r.measure as string)) fail("'measure' is one of " + MEASURES.join(", "));
  if (!Array.isArray(r.upstream) || !r.upstream.every(u => typeof u === "string" && /^[A-Za-z0-9.-]{1,20}$/.test(u))) fail("'upstream' is a list of the source's codes");
  const kind = r.measure as MeasureKind, own = r.target === "own display";
  if (own !== (kind === "elevation" || kind === "plan-angle" || kind === "distance")) fail("the measure " + kind + " does not belong to the target kind " + String(r.target));

  if (!Array.isArray(r.variants) || !r.variants.length || r.variants.length > 8) fail("needs one to eight [[variants]]");
  const variants: CheckVariant[] = (r.variants as unknown[]).map((v, n) => {
    const at = "variant " + (n + 1) + ": ";
    if (!plain(v)) return fail(at + "not a table");
    const extra = Object.keys(v).filter(k => !VARIANT_KEYS.has(k));
    if (extra.length) fail(at + "unknown key " + extra.join(", "));
    if (!text(v.name) || !text(v.when)) fail(at + "'name' and 'when' are needed");
    if (v.chosen_when !== undefined && !(SEAT_RULES as readonly unknown[]).includes(v.chosen_when)) fail(at + "'chosen_when' is one of " + SEAT_RULES.join(", "));
    const num = (k: string) => { const x = v[k]; if (x !== undefined && !(typeof x === "number" && Number.isFinite(x))) fail(at + "'" + k + "' is not a number"); return x as number | undefined; };
    const band = (lo?: number, hi?: number): Band => ({ ...(lo !== undefined ? { min: lo } : {}), ...(hi !== undefined ? { max: hi } : {}) });
    const limit = band(num("min"), num("max")), pmin = num("preferred_min"), pmax = num("preferred_max");
    if (limit.min === undefined && limit.max === undefined) fail(at + "needs 'min' or 'max'");
    if ((limit.min ?? -Infinity) > (limit.max ?? Infinity)) fail(at + "'min' is above 'max'");
    const preferred = pmin !== undefined || pmax !== undefined ? band(pmin, pmax) : undefined;
    if (preferred) {
      if ((preferred.min ?? -Infinity) > (preferred.max ?? Infinity)) fail(at + "'preferred_min' is above 'preferred_max'");
      // the preferred band lies inside the limits; an open end of it takes the limit's
      if ((preferred.min ?? limit.min ?? -Infinity) < (limit.min ?? -Infinity) || (preferred.max ?? limit.max ?? Infinity) > (limit.max ?? Infinity)) fail(at + "the preferred band is not inside the limits");
      if (preferred.min === undefined && limit.min !== undefined) preferred.min = limit.min;
      if (preferred.max === undefined && limit.max !== undefined) preferred.max = limit.max;
    }
    // an unsigned angle off a centre line has an upper end only
    if (kind === "normal-angle" && (limit.min !== undefined || pmin !== undefined || limit.max === undefined)) fail(at + "a normal-angle takes 'max' (and 'preferred_max') only");
    return { name: v.name as string, when: v.when as string, ...(v.chosen_when ? { chosen_when: v.chosen_when as CheckVariant["chosen_when"] } : {}), limits: { limit, ...(preferred ? { preferred } : {}) } };
  });
  if (new Set(variants.map(v => v.name)).size !== variants.length) fail("two variants share a name");
  for (const rule of SEAT_RULES) if (variants.filter(v => v.chosen_when === rule).length > 1) fail("two variants are chosen for " + rule);

  if (!Array.isArray(r.examples) || r.examples.length < 2 || r.examples.length > 12) fail("needs two to twelve [[examples]]");
  const examples: CheckExample[] = (r.examples as unknown[]).map((e, n) => {
    const at = "example " + (n + 1) + ": ";
    if (!plain(e)) return fail(at + "not a table");
    const extra = Object.keys(e).filter(k => !EXAMPLE_KEYS.has(k));
    if (extra.length) fail(at + "unknown key " + extra.join(", "));
    if (!variants.some(v => v.name === e.variant)) fail(at + "names no variant of this check");
    if (!numbers(e.eye, 3) || !numbers(e.target, 3)) fail(at + "'eye' and 'target' are points [x, y, z]");
    for (const k of ["axis", "normal"] as const) if (e[k] !== undefined && !numbers(e[k], 3)) fail(at + "'" + k + "' is a direction [x, y, z]");
    if (e.size !== undefined && !numbers(e.size, 2)) fail(at + "'size' is [width, height]");
    if (e.expect !== "preferred" && e.expect !== "inside" && e.expect !== "outside") fail(at + "'expect' is preferred, inside or outside");
    if (e.value !== undefined && !(typeof e.value === "number" && Number.isFinite(e.value))) fail(at + "'value' is not a number");
    return e as unknown as CheckExample;
  });
  if (!examples.some(e => e.expect === "outside") || !examples.some(e => e.expect !== "outside")) fail("its examples need one outside and one not outside");

  const check = { ...Object.fromEntries([...STRINGS, ...OPTIONAL].filter(k => r[k] !== undefined).map(k => [k, r[k]])), upstream: r.upstream, accepted: [], variants, examples } as unknown as Check;
  // a block whose own examples it does not meet is not a check
  for (const [n, e] of examples.entries()) {
    const got = runExample(check, e);
    if (typeof got === "string") fail("example " + (n + 1) + " cannot be measured: " + got);
    else if (got.word !== e.expect) fail("example " + (n + 1) + " gives " + got.word + " (" + got.value + "), the block expects " + e.expect);
    else if (e.value !== undefined && Math.abs(got.value - e.value) > 0.05) fail("example " + (n + 1) + " gives " + got.value + ", the block states " + e.value);
  }
  return check;
}

/** The subject of a worked example: a flat sheet facing `normal`, its width horizontal. */
export function exampleSubject(e: CheckExample): Subject {
  const n = e.normal, h = n ? Math.hypot(n[0], n[1]) : 0;
  const across: V3 | undefined = n && h > 0 ? [n[1] / h, -n[0] / h, 0] : undefined;
  const up: V3 | undefined = n && across ? [across[1] * n[2] - across[2] * n[1], across[2] * n[0] - across[0] * n[2], across[0] * n[1] - across[1] * n[0]] : undefined;
  return { eye: e.eye, ...(e.axis ? { axis: e.axis } : {}), target: { point: e.target, ...(n ? { normal: n } : {}), ...(across ? { across } : {}), ...(up ? { up } : {}), ...(e.size ? { size: e.size } : {}), flat: true } };
}
export function runExample(check: Check, e: CheckExample): { value: number; word: Word } | string {
  const variant = check.variants.find(v => v.name === e.variant);
  if (!variant) return "no such variant";
  const m = measure(check.measure, exampleSubject(e));
  return typeof m === "string" ? m : { value: m.value, word: wordOf(m.value, variant.limits) };
}

export type ChosenBy = "argument" | "default rule" | "only variant";
/** The variant asked for by name; else the one the block's rule picks for this many seats paired with the target; else
 *  the first. Never decided silently: the reply says how it was chosen. An unknown name gives null. */
export function chooseVariant(check: Check, seats: number, asked?: string): { variant: CheckVariant; chosenBy: ChosenBy } | null {
  if (asked !== undefined) { const v = check.variants.find(x => x.name === asked); return v ? { variant: v, chosenBy: "argument" } : null; }
  if (check.variants.length === 1) return { variant: check.variants[0]!, chosenBy: "only variant" };
  const rule = seats >= 2 ? "several seats" : "one seat";
  return { variant: check.variants.find(v => v.chosen_when === rule) ?? check.variants[0]!, chosenBy: "default rule" };
}

export type ValueWord = Word | "too close to call";
export interface Judged {
  measured: Measured;
  /** the word of the unrounded comparison */
  nominal: Word;
  /** `nominal`, or "too close to call" when the flip distance is smaller than the model range */
  word: ValueWord;
  /** metres; see measures.ts flip() */
  flip: number | null; flipTo: Word | null; margin: number | null;
}
/** One measured eye against a variant's bands. `range` is the model range in metres (how well the model knows where the
 *  two ends are), or null where the model states none: then the word stands. */
export function judge(kind: MeasureKind, limits: Limits, measured: Measured, range: number | null): Judged {
  const nominal = wordOf(measured.value, limits), f = flip(kind, limits, measured.at, measured.scale);
  const close = range !== null && f.flip !== null && f.flip < range;
  return { measured, nominal, word: close ? "too close to call" : nominal, flip: f.flip, flipTo: f.to, margin: f.margin };
}

export type FindingWord = "outside" | "too close to call" | "no checked eye outside";
export interface Summary {
  word: FindingWord;
  /** indexes into the values: firmly outside; within the model range of a limit; firmly in the preferred band; within the
   *  model range of the preferred band's edge */
  outside: number[]; tooClose: number[]; preferred: number[] | null; preferredClose: number[] | null;
  /** every value further from the nearest limit than `far` metres, on the inside, and nothing to say about a preferred band */
  far: boolean;
  /** the smallest distance to a limit over the values, metres, signed (negative: outside) */
  worstMargin: number | null;
}
/** A finding's word from its values, worst first: outside if an eye is outside by more than the model range; else too
 *  close to call if an eye is within the model range of a limit; else no checked eye outside. A value that is too
 *  close to call between "inside" and "preferred" does not make the finding too close to call: it is listed under the
 *  preferred band. `far`: the distance beyond which a finding is far inside its limits (metres), or null. */
export function summarise(values: Judged[], limits: Limits, range: number | null, far: number | null): Summary {
  const within = (j: Judged) => range !== null && j.margin !== null && Math.abs(j.margin) < range;
  const index = (keep: (j: Judged) => boolean) => values.flatMap((j, n) => keep(j) ? [n] : []);
  const outside = index(j => j.nominal === "outside" && !within(j)), tooClose = index(within);
  const preferred = limits.preferred ? index(j => j.word === "preferred") : null;
  const preferredClose = limits.preferred ? index(j => j.word === "too close to call" && !within(j)) : null;
  const margins = values.map(j => j.margin).filter((m): m is number => m !== null);
  const worstMargin = margins.length ? Math.min(...margins) : null;
  const word: FindingWord = outside.length ? "outside" : tooClose.length ? "too close to call" : "no checked eye outside";
  const settled = !limits.preferred || preferred!.length === values.length;
  return { word, outside, tooClose, preferred, preferredClose, worstMargin,
    far: word === "no checked eye outside" && far !== null && values.length > 0 && values.every(j => j.margin !== null && j.margin > far) && settled };
}
