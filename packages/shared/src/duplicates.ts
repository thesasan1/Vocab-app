import { z } from 'zod';
import { CATEGORY_SLUGS } from './categories.js';

/**
 * Layered duplicate detection (D-054).
 * Layer 1 `exact`: the same normalized term (normalizeTerm).
 * Layer 2 `variant`: the same match key: contractions expanded, punctuation dropped, a leading
 *   "to" removed, placeholders and possessives unified, and each word reduced to a crude stem,
 *   so "broke the ice", "Breaking the ice!" and "break the ice" share one key.
 * Layer 3 `similar`: trigram similarity in Postgres (pg_trgm).
 * Layer 4: on request, the AI judges the similar short list; its verdict is advice only.
 */
export const DUPLICATE_LAYERS = ['exact', 'variant', 'similar'] as const;
export type DuplicateLayer = (typeof DUPLICATE_LAYERS)[number];

/** Similarity at or above this counts as "similar" (pg_trgm similarity, 0..1). */
export const SIMILARITY_THRESHOLD = 0.45;
export const MAX_DUPLICATE_CANDIDATES = 5;

const CONTRACTIONS: Array<[RegExp, string]> = [
  [/\bwon't\b/g, 'will not'],
  [/\bcan't\b/g, 'can not'],
  [/\bcannot\b/g, 'can not'],
  [/\bshan't\b/g, 'shall not'],
  [/n't\b/g, ' not'],
  [/'re\b/g, ' are'],
  [/'ve\b/g, ' have'],
  [/'ll\b/g, ' will'],
  [/'m\b/g, ' am'],
  [/'d\b/g, ' would'],
];

const PLACEHOLDERS: Record<string, string> = {
  somebody: 'sb',
  someone: 'sb',
  sb: 'sb',
  something: 'sth',
  sth: 'sth',
  "one's": "one's",
  my: "one's",
  your: "one's",
  his: "one's",
  her: "one's",
  its: "one's",
  our: "one's",
  their: "one's",
  "someone's": "one's",
  "somebody's": "one's",
  "sb's": "one's",
};

const IRREGULAR: Record<string, string> = {};
for (const [base, forms] of Object.entries({
  be: 'am is are was were been being',
  have: 'has had having',
  do: 'does did done doing',
  go: 'goes went gone going',
  break: 'broke broken',
  take: 'took taken',
  give: 'gave given',
  get: 'got gotten',
  come: 'came',
  run: 'ran',
  make: 'made',
  bring: 'brought',
  catch: 'caught',
  keep: 'kept',
  leave: 'left',
  hold: 'held',
  fall: 'fell fallen',
  find: 'found',
  tell: 'told',
  think: 'thought',
  say: 'said',
  see: 'saw seen',
  speak: 'spoke spoken',
  hang: 'hung',
  stand: 'stood',
  throw: 'threw thrown',
  wear: 'wore worn',
  tear: 'tore torn',
  write: 'wrote written',
  ride: 'rode ridden',
  rise: 'rose risen',
  drive: 'drove driven',
  eat: 'ate eaten',
  sell: 'sold',
  buy: 'bought',
  pay: 'paid',
  lay: 'laid',
  lie: 'lay lain lying',
  lose: 'lost',
  feel: 'felt',
  meet: 'met',
  send: 'sent',
  spend: 'spent',
  build: 'built',
  dig: 'dug',
  stick: 'stuck',
  sit: 'sat',
  win: 'won',
  fight: 'fought',
  teach: 'taught',
  sleep: 'slept',
  bite: 'bit bitten',
  blow: 'blew blown',
  grow: 'grew grown',
  know: 'knew known',
  draw: 'drew drawn',
  fly: 'flew flown flies',
  shake: 'shook shaken',
  wake: 'woke woken',
  forget: 'forgot forgotten',
  begin: 'began begun',
  drink: 'drank drunk',
  swim: 'swam swum',
  sing: 'sang sung',
  ring: 'rang rung',
})) {
  for (const f of forms.split(' ')) IRREGULAR[f] = base;
}

/** A crude, consistent stem: the same for the common inflections of a word (not a real lemma). */
export function stemWord(word: string): string {
  let w = IRREGULAR[word] ?? word;
  if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith('ied')) w = `${w.slice(0, -3)}y`;
  else if (w.length > 4 && w.endsWith('ed') && !w.endsWith('eed')) w = w.slice(0, -2);
  else if (w.length > 4 && /(ch|sh|x|ss|z)es$/.test(w)) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  // running → runn → run, stopped → stopp → stop
  if (w.length > 3 && /([bdgklmnprt])\1$/.test(w)) w = w.slice(0, -1);
  // make / making / made → mak; postpone / postponed → postpon
  if (w.length > 3 && w.endsWith('e') && !w.endsWith('ee')) w = w.slice(0, -1);
  return w;
}

/** Layer 2 key: equal keys mean "probably the same item written differently". */
export function matchKey(term: string): string {
  let s = term.normalize('NFKC').toLowerCase().replace(/[\u2018\u2019\u02bc`]/g, "'");
  for (const [re, to] of CONTRACTIONS) s = s.replace(re, to);
  s = s.replace(/\bsb\./g, 'sb').replace(/\bsth\./g, 'sth');
  const words = s
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter(Boolean);
  if (words.length > 1 && words[0] === 'to') words.shift();
  return words.map((w) => PLACEHOLDERS[w] ?? stemWord(w.replace(/'s$/, ''))).join(' ');
}

export const duplicateCheckSchema = z
  .object({
    category: z.enum(CATEGORY_SLUGS).optional(),
    term: z.string().trim().min(1).max(1000),
    /** Ask the AI to judge the similar short list (uses one AI request). */
    ai: z.boolean().default(false),
    /** When editing an entry, leave it out of the results. */
    excludeId: z.uuid().optional(),
  })
  .strict();
export type DuplicateCheckInput = z.input<typeof duplicateCheckSchema>;

export interface DuplicateCandidate {
  id: string;
  term: string;
  category: string;
  layer: DuplicateLayer;
  /** 1 for exact and variant; the trigram similarity for similar. */
  score: number;
  /** The AI's advice, only when asked: true = same item, false = different. */
  aiSame?: boolean;
  aiReason?: string;
}

/** What the AI must return when judging candidates. */
export const duplicateJudgementSchema = z.object({
  judgements: z
    .array(z.object({ id: z.string().min(1).max(64), same: z.boolean(), reason: z.string().trim().max(300).optional() }))
    .max(MAX_DUPLICATE_CANDIDATES),
});

/** Merge another entry into this one (D-055). */
export const mergeEntriesSchema = z.object({ sourceId: z.uuid() }).strict();
export type MergeEntriesInput = z.infer<typeof mergeEntriesSchema>;

function blank(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);
}

/**
 * Fills the target's empty fields from the source; a value the target already has is never
 * replaced. Only fields the target's category has are copied.
 */
export function mergeEntryData(target: Record<string, unknown>, source: Record<string, unknown>, targetFields: string[]): { data: Record<string, unknown>; filled: string[] } {
  const data = { ...target };
  const filled: string[] = [];
  for (const f of targetFields) {
    if (blank(data[f]) && !blank(source[f])) {
      data[f] = source[f];
      filled.push(f);
    }
  }
  return { data, filled };
}
