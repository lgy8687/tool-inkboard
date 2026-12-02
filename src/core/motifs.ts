import type { ScriptSentence } from "./ingest.ts";
import type { AnchorCue } from "./types.ts";

/**
 * 本地分镜用的少量「这一段在讲什么」。
 * 先按段落定场景，再从这里挑最多两个陪衬。
 * 不扫描素材库关键词，也不为了用上某个图标去改句子。
 * 对不上就这一镜不画，字幕照样走。
 */
export const SCENE_MOTIFS: ReadonlyArray<{ phrase: string; assetId: string; priority: number }> = [
  { phrase: "打勾", assetId: "check", priority: 100 },
  { phrase: "打叉", assetId: "cross", priority: 100 },
  { phrase: "开不了头", assetId: "question", priority: 80 },
  { phrase: "步骤", assetId: "list", priority: 70 },
  { phrase: "任务", assetId: "document", priority: 60 },
  { phrase: "闹钟", assetId: "clock", priority: 80 },
  { phrase: "窗边", assetId: "window", priority: 70 },
  { phrase: "休息", assetId: "cup", priority: 50 },
  { phrase: "下一笔", assetId: "pen", priority: 70 },
  { phrase: "出门跑车", assetId: "car", priority: 60 },
  { phrase: "买车", assetId: "car", priority: 75 },
  { phrase: "窟窿", assetId: "coin", priority: 70 },
  { phrase: "租车合同", assetId: "document", priority: 80 },
  { phrase: "租金", assetId: "coin", priority: 70 },
  { phrase: "找不到", assetId: "search", priority: 70 },
  { phrase: "流水", assetId: "coin", priority: 65 },
  { phrase: "家里", assetId: "home", priority: 75 },
  { phrase: "时间固定", assetId: "clock", priority: 60 },
  { phrase: "路上", assetId: "footsteps", priority: 55 },
  { phrase: "存下", assetId: "coin", priority: 60 },
  { phrase: "没得选", assetId: "person", priority: 70 },
  { phrase: "方向盘", assetId: "car", priority: 85 },
  { phrase: "回报", assetId: "coin", priority: 76 },
  { phrase: "一家人", assetId: "home", priority: 74 },
  { phrase: "留言", assetId: "bubble", priority: 70 },
  { phrase: "大喇叭", assetId: "mic", priority: 70 },
  { phrase: "疑问", assetId: "question", priority: 40 },
];

export interface MotifVisual {
  sentenceIndex: number;
  phrase: string;
  cue: AnchorCue;
  assetId: string;
  emphasis: "primary" | "secondary";
}

interface Hit {
  sentenceIndex: number;
  phrase: string;
  start: number;
  end: number;
  assetId: string;
  priority: number;
}

/** 一个场景最多两个笔画。短语要落在原文上，而且彼此不重叠。 */
export function visualsForScene(sentences: ScriptSentence[]): MotifVisual[] {
  const hits: Hit[] = [];
  for (const sentence of sentences) {
    for (const motif of SCENE_MOTIFS) {
      if (Array.from(motif.phrase).length < 2) continue;
      const local = sentence.text.indexOf(motif.phrase);
      if (local < 0) continue;
      hits.push({
        sentenceIndex: sentence.index,
        phrase: motif.phrase,
        start: sentence.start + local,
        end: sentence.start + local + motif.phrase.length,
        assetId: motif.assetId,
        priority: motif.priority,
      });
    }
  }
  hits.sort((a, b) => b.priority - a.priority || b.phrase.length - a.phrase.length || a.start - b.start);

  const chosen: Hit[] = [];
  const usedAssets = new Set<string>();
  for (const hit of hits) {
    if (chosen.length >= 2) break;
    if (usedAssets.has(hit.assetId)) continue;
    const overlaps = chosen.some((other) => hit.start < other.end && hit.end > other.start);
    if (overlaps) continue;
    chosen.push(hit);
    usedAssets.add(hit.assetId);
  }

  const primary = [...chosen].sort((a, b) => b.priority - a.priority || a.start - b.start)[0];
  return chosen
    .sort((a, b) => a.start - b.start)
    .map((hit) => ({
      sentenceIndex: hit.sentenceIndex,
      phrase: hit.phrase,
      cue: "after" as const,
      assetId: hit.assetId,
      emphasis: hit === primary ? "primary" : "secondary",
    }));
}
