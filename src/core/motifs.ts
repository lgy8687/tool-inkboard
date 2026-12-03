import { LIBRARY } from "../assets/library.ts";
import type { ScriptSentence } from "./ingest.ts";
import type { AnchorCue } from "./types.ts";

/**
 * 本地分镜用的「这一段在讲什么」。
 * 先按段落定场景，再挑选匹配的笔画。短语必须是原文里的连续切片。
 * 写在 SCENE_MOTIFS 里的短语优先，用来保住示例里已经对上的那几个。
 * 其余用素材的中文名和别名。太泛的词只给搜索，不自动画上去。
 * 对不上就这一镜不画，字幕照样走。不会为了用上某个图标去改句子。
 */

/**
 * 这些词几乎每段都会碰到。留在 keywords 里是为了能搜到，不拿来自动配图。
 */
const MATCH_STOPWORDS = new Set([
  "大家",
  "人们",
  "人群",
  "开始",
  "时间",
  "小时",
  "分钟",
  "一句",
  "句话",
  "问题",
  "怎么",
  "为什么",
  "看到",
  "看见",
  "正确",
  "完成",
  "重要",
  "喜欢",
  "方法",
  "设置",
  "重点",
  "放松",
  "生长",
]);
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
  { phrase: "走出家门", assetId: "lc-door-open", priority: 85 },
  { phrase: "充电站", assetId: "lc-plug", priority: 85 },
  { phrase: "特惠车", assetId: "lc-car-taxi-front", priority: 85 },
  { phrase: "五星好评", assetId: "star", priority: 85 },
  { phrase: "打赏", assetId: "lc-wallet", priority: 70 },
  { phrase: "聊聊", assetId: "bubble", priority: 55 },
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

interface MatchPhrase {
  phrase: string;
  assetId: string;
  priority: number;
}

function aliasPriority(phrase: string): number {
  return 12 + Math.min(Array.from(phrase).length, 8);
}

/** 手写短语在前，素材别名在后。同一素材的同一短语只留优先级更高的那条。 */
export function matchPhrases(): MatchPhrase[] {
  const phrases: MatchPhrase[] = SCENE_MOTIFS.map((motif) => ({ ...motif }));
  const rank = new Map(phrases.map((item) => [`${item.assetId}\0${item.phrase}`, item.priority]));
  for (const asset of LIBRARY) {
    if (asset.id === "label" || asset.kind === "text" || asset.paths.length === 0) continue;
    const aliases = [asset.name, ...asset.keywords];
    for (const raw of aliases) {
      const phrase = raw.trim();
      if (Array.from(phrase).length < 2 || MATCH_STOPWORDS.has(phrase)) continue;
      const key = `${asset.id}\0${phrase}`;
      const priority = aliasPriority(phrase);
      const existing = rank.get(key);
      if (existing !== undefined && existing >= priority) continue;
      rank.set(key, priority);
      if (existing === undefined) phrases.push({ phrase, assetId: asset.id, priority });
      else {
        const found = phrases.find((item) => item.assetId === asset.id && item.phrase === phrase);
        if (found) found.priority = priority;
      }
    }
  }
  return phrases;
}

const PHRASES = matchPhrases();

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

/** 一个场景最多八个笔画。短语要落在原文上，而且彼此不重叠。 */
export function visualsForScene(sentences: ScriptSentence[]): MotifVisual[] {
  const hits: Hit[] = [];
  for (const sentence of sentences) {
    for (const motif of PHRASES) {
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
    if (chosen.length >= 8) break;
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
