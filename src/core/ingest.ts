/**
 * 把文案切成节拍。空行分段，句号、问号、叹号、分号断句。
 * 逗号不断开，避免半句话变成一拍。
 */
export function splitScript(script: string): string[] {
  const normalized = script.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const beats: string[] = [];
  for (const block of normalized.split(/\n+/)) {
    const parts = block.split(/(?<=[。！？!?；;])/u);
    for (const part of parts) {
      const text = part.replace(/\s+/g, " ").trim();
      if (text) beats.push(text);
    }
  }
  return beats;
}

export function makeLabel(text: string): string {
  const stripped = text.replace(/[。！？!?，,、；;：:「」『』""''\s]/gu, "");
  const chars = Array.from(stripped);
  if (chars.length <= 12) return chars.join("") || "这一拍";
  return chars.slice(0, 12).join("");
}

export function titleFromSentences(sentences: string[]): string {
  const raw = (sentences[0] ?? "未命名").replace(/[。！？!?]/gu, "");
  const chars = Array.from(raw.trim());
  return chars.slice(0, 16).join("") || "未命名墨板";
}
