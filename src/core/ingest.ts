const SOFT = new Set(["，", "、", "；", ";"]);
const HARD = new Set(["。", "！", "？", "!", "?"]);
const BREAKS = new Set([...SOFT, ...HARD]);

/** 短于这个字数的分句并进相邻的一口气，避免「普通上班的工资，」单独占一行。 */
const MIN_BREATH = 8;
/** 一行字幕的上限。再长就拆成下一条弹幕。 */
const MAX_BREATH = 18;

export interface ScriptSentence {
  index: number;
  /** script.slice(start, end)。弹幕是原文切片，可以停在逗号上。 */
  text: string;
  start: number;
  end: number;
  /** 空行分段。同一段里的弹幕共用一个场景。 */
  paragraphIndex: number;
}

interface Atomic {
  start: number;
  end: number;
  paragraphIndex: number;
  hard: boolean;
}

/**
 * 段落用空行切开，那是镜头。
 * 弹幕按一口气切：逗号、顿号、分号和句号都是断点，再把过短的分句收成一行。
 * 不改字：每一条都是 script 上的连续切片。
 */
export function splitSentences(script: string): ScriptSentence[] {
  const atomics = scanAtomics(script);
  const sentences: ScriptSentence[] = [];
  let bucket: Atomic[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    for (const breath of packBreaths(script, bucket)) sentences.push(breath);
    bucket = [];
  };

  for (const atomic of atomics) {
    const current = bucket[0];
    if (current && atomic.paragraphIndex !== current.paragraphIndex) flush();
    bucket.push(atomic);
    if (atomic.hard) flush();
  }
  flush();

  return sentences.map((sentence, index) => ({ ...sentence, index }));
}

/** 兼容旧调用：只要字幕文本。 */
export function splitScript(script: string): string[] {
  return splitSentences(script).map((sentence) => sentence.text);
}

export function titleFromSentences(sentences: string[]): string {
  const raw = (sentences[0] ?? "未命名").replace(/[。！？!?，,]/gu, "");
  const chars = Array.from(raw.trim());
  return chars.slice(0, 18).join("") || "未命名墨板";
}

/** 字幕按顺序拼回原文，中间只允许空白。用来确认流水线没有改字。 */
export function captionsMatchScript(
  script: string,
  captions: Array<{ text: string; start?: number; end?: number }>,
): boolean {
  let cursor = 0;
  for (const caption of captions) {
    if (typeof caption.start !== "number" || typeof caption.end !== "number") return false;
    if (caption.start < cursor || caption.end < caption.start) return false;
    if (script.slice(caption.start, caption.end) !== caption.text) return false;
    if (script.slice(cursor, caption.start).trim() !== "") return false;
    cursor = caption.end;
  }
  return script.slice(cursor).trim() === "";
}

function scanAtomics(script: string): Atomic[] {
  const atomics: Atomic[] = [];
  let paragraphIndex = 0;
  let index = 0;
  const length = script.length;

  while (index < length) {
    const ch = script[index] ?? "";
    if (ch === "\n" || ch === "\r") {
      let newlines = 0;
      while (index < length && (script[index] === "\n" || script[index] === "\r")) {
        if (script[index] === "\n") newlines += 1;
        index += 1;
      }
      if (newlines >= 2 && atomics.length > 0) paragraphIndex += 1;
      continue;
    }

    const rawStart = index;
    while (index < length && script[index] !== "\n" && script[index] !== "\r") {
      const current = script[index] ?? "";
      index += 1;
      if (BREAKS.has(current)) break;
    }
    let start = rawStart;
    let end = index;
    while (start < end && /\s/u.test(script[start] ?? "")) start += 1;
    while (end > start && /\s/u.test(script[end - 1] ?? "")) end -= 1;
    if (start >= end) continue;
    const last = script[end - 1] ?? "";
    atomics.push({ start, end, paragraphIndex, hard: HARD.has(last) });
  }
  return atomics;
}

function packBreaths(script: string, clauses: Atomic[]): ScriptSentence[] {
  const groups: Atomic[][] = [];
  let current: Atomic[] = [];
  for (const clause of clauses) {
    if (current.length === 0) {
      current = [clause];
      continue;
    }
    const joined = [...current, clause];
    if (measure(script, current) < MIN_BREATH && measure(script, joined) <= MAX_BREATH) {
      current = joined;
      continue;
    }
    groups.push(current);
    current = [clause];
  }
  if (current.length > 0) groups.push(current);
  if (groups.length >= 2) {
    const last = groups[groups.length - 1] ?? [];
    const previous = groups[groups.length - 2] ?? [];
    if (measure(script, last) < MIN_BREATH && measure(script, [...previous, ...last]) <= MAX_BREATH) {
      groups.splice(groups.length - 2, 2, [...previous, ...last]);
    }
  }
  const paragraphIndex = clauses[0]?.paragraphIndex ?? 0;
  return groups.map((items) => {
    const start = items[0]?.start ?? 0;
    const end = items[items.length - 1]?.end ?? start;
    return { index: 0, text: script.slice(start, end), start, end, paragraphIndex };
  });
}

function measure(script: string, items: Atomic[]): number {
  const start = items[0]?.start ?? 0;
  const end = items[items.length - 1]?.end ?? start;
  return contentLength(script.slice(start, end));
}

function contentLength(text: string): number {
  let count = 0;
  for (const char of text) {
    if (/[\s，、；;。！？!?：:（）()「」『』“”‘’…—-]/u.test(char)) continue;
    count += 1;
  }
  return count;
}
