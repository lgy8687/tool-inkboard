import { LIBRARY, SHAPE_IDS, getAsset } from "../assets/library.ts";
import type { Concept } from "./types.ts";

const SHAPES = [...SHAPE_IDS];

function hashText(text: string, salt: number): number {
  let hash = salt + 1;
  for (const char of text) {
    hash = (Math.imul(hash, 33) + (char.codePointAt(0) ?? 0)) >>> 0;
  }
  return hash;
}

export function placeholderId(text: string, salt: number): string {
  return SHAPES[hashText(text, salt) % SHAPES.length] ?? SHAPES[0];
}

function placeholderPair(text: string): [string, string] {
  const first = placeholderId(text, 0);
  let second = placeholderId(text, 1);
  if (second === first) {
    second = SHAPES[(SHAPES.indexOf(first as (typeof SHAPES)[number]) + 1) % SHAPES.length] ?? SHAPES[1];
  }
  return [first, second];
}

interface KeywordHit {
  term: string;
  hint: string;
  length: number;
  index: number;
}

/** 按关键词把一句台词配上 2–3 个素材。对不上就用几何占位。 */
export function conceptsFromText(text: string): Concept[] {
  const hits: KeywordHit[] = [];
  for (const asset of LIBRARY) {
    if (asset.kind === "shape" || asset.kind === "text") continue;
    for (const keyword of asset.keywords) {
      const index = text.indexOf(keyword);
      if (index >= 0) {
        hits.push({
          term: keyword,
          hint: asset.id,
          length: Array.from(keyword).length,
          index,
        });
      }
    }
  }
  hits.sort((a, b) => b.length - a.length || a.index - b.index);

  const found: Concept[] = [];
  const used = new Set<string>();
  const covered: Array<[number, number]> = [];
  for (const hit of hits) {
    if (used.has(hit.hint)) continue;
    const end = hit.index + hit.term.length;
    const overlaps = covered.some(([start, stop]) => hit.index < stop && end > start);
    if (overlaps) continue;
    covered.push([hit.index, end]);
    used.add(hit.hint);
    found.push({ term: hit.term, hint: hit.hint });
    if (found.length >= 3) break;
  }

  if (found.length === 0) {
    const [first, second] = placeholderPair(text);
    return [
      { term: "要点", hint: first },
      { term: "补充", hint: second },
    ];
  }
  if (found.length === 1) {
    const [first, second] = placeholderPair(text);
    const extra = first === found[0]?.hint ? second : first;
    found.push({ term: "占位", hint: extra });
  }
  return found;
}

export function resolveAssetId(hint: string | undefined, term: string): string {
  if (hint && getAsset(hint) && hint !== "label") return hint;
  const matched = conceptsFromText(term)[0];
  return matched?.hint && getAsset(matched.hint) ? matched.hint : placeholderId(term, 0);
}
