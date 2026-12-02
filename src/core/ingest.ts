const ENDERS = new Set(["。", "！", "？", "!", "?", "；", ";"]);

export interface ScriptSentence {
  index: number;
  /** script.slice(start, end)，含句末标点，不含两侧空白。 */
  text: string;
  start: number;
  end: number;
  /** 空行分段。同一段里的句子共用一个场景。 */
  paragraphIndex: number;
}

/**
 * 按句末标点把原文切成字幕。
 * 逗号不断开。空行只用来分段，不写进字幕。
 * 不改字：每一句都是 script 上的一段切片。
 */
export function splitSentences(script: string): ScriptSentence[] {
  const sentences: ScriptSentence[] = [];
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
      if (newlines >= 2 && sentences.length > 0) paragraphIndex += 1;
      continue;
    }

    const rawStart = index;
    while (index < length && script[index] !== "\n" && script[index] !== "\r") {
      const current = script[index] ?? "";
      index += 1;
      if (ENDERS.has(current)) break;
    }
    let start = rawStart;
    let end = index;
    while (start < end && /\s/u.test(script[start] ?? "")) start += 1;
    while (end > start && /\s/u.test(script[end - 1] ?? "")) end -= 1;
    if (start >= end) continue;
    sentences.push({
      index: sentences.length,
      text: script.slice(start, end),
      start,
      end,
      paragraphIndex,
    });
  }
  return sentences;
}

/** 兼容旧调用：只要字幕文本。 */
export function splitScript(script: string): string[] {
  return splitSentences(script).map((sentence) => sentence.text);
}

export function titleFromSentences(sentences: string[]): string {
  const raw = (sentences[0] ?? "未命名").replace(/[。！？!?]/gu, "");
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
