import type { ScriptSentence } from "./ingest.ts";
import { titleFromSentences } from "./ingest.ts";
import { assetCatalog, completeChat, parseModelJson } from "./llm.ts";
import { visualsForScene, type MotifVisual } from "./motifs.ts";
import { getAsset } from "../assets/library.ts";
import type { AnchorCue, LlmSettings, PipelineImage, RevealKind } from "./types.ts";

export interface VisualSpec {
  sentenceIndex: number;
  phrase: string;
  cue: AnchorCue;
  emphasis: "primary" | "secondary";
  assetId?: string;
  imageSrc?: string;
  imageName?: string;
  imageWidth?: number;
  imageHeight?: number;
  reveal?: Exclude<RevealKind, "draw">;
}

export interface ScenePlan {
  sentenceIndexes: number[];
  visuals: VisualSpec[];
}

export interface PlanResult {
  title: string;
  scenes: ScenePlan[];
  generatedBy: "mock" | "llm";
  warnings: string[];
}

/** 空行是本地的场景边界。一段里的句子停在同一个镜头里。 */
export function localScenes(sentences: ScriptSentence[]): ScenePlan[] {
  const scenes: ScenePlan[] = [];
  let paragraph = -1;
  for (const sentence of sentences) {
    if (!scenes.length || sentence.paragraphIndex !== paragraph) {
      scenes.push({ sentenceIndexes: [], visuals: [] });
      paragraph = sentence.paragraphIndex;
    }
    scenes[scenes.length - 1]?.sentenceIndexes.push(sentence.index);
  }
  for (const scene of scenes) {
    const group = scene.sentenceIndexes.map((index) => sentences[index]).filter((item): item is ScriptSentence => Boolean(item));
    scene.visuals = visualsForScene(group).map(toSpec);
  }
  return scenes;
}

function toSpec(visual: MotifVisual): VisualSpec {
  return {
    sentenceIndex: visual.sentenceIndex,
    phrase: visual.phrase,
    cue: visual.cue,
    emphasis: visual.emphasis,
    assetId: visual.assetId,
  };
}

/**
 * 模型只能建议场景边界，以及把现有素材挂到原文的哪一段。
 * 句序必须原样覆盖。短语必须是该句里的连续原文。画面标题一律丢掉。
 */
export function scenesFromModel(sentences: ScriptSentence[], payload: unknown): ScenePlan[] {
  if (!payload || typeof payload !== "object") throw new Error("模型 JSON 不是对象");
  const record = payload as { scenes?: unknown };
  if (!Array.isArray(record.scenes)) throw new Error("模型没有返回场景");

  const seen: number[] = [];
  const scenes: ScenePlan[] = [];
  for (const item of record.scenes) {
    if (!item || typeof item !== "object") throw new Error("场景不是对象");
    const rawIndexes = (item as { sentences?: unknown }).sentences;
    if (!Array.isArray(rawIndexes) || rawIndexes.length === 0) throw new Error("场景没有原句");
    const indexes: number[] = [];
    for (const value of rawIndexes) {
      if (typeof value !== "number" || !Number.isInteger(value)) throw new Error("句序号不是整数");
      if (value !== seen.length || value < 0 || value >= sentences.length) {
        throw new Error("场景没有按原句顺序覆盖全文");
      }
      seen.push(value);
      indexes.push(value);
    }
    const visuals: VisualSpec[] = [];
    const rawVisuals = (item as { visuals?: unknown }).visuals;
    if (Array.isArray(rawVisuals)) {
      for (const visual of rawVisuals) {
        const spec = visualFromModel(sentences, indexes, visual, visuals.length);
        if (!spec) continue;
        if (visuals.some((item) => item.assetId === spec.assetId)) continue;
        if (visuals.length >= 8) continue;
        visuals.push(spec);
      }
    }
    scenes.push({ sentenceIndexes: indexes, visuals });
  }
  if (seen.length !== sentences.length) {
    throw new Error(`模型覆盖了 ${seen.length} 句，原文有 ${sentences.length} 句`);
  }
  return scenes;
}

function visualFromModel(sentences: ScriptSentence[], indexes: number[], visual: unknown, count: number): VisualSpec | null {
  if (!visual || typeof visual !== "object") return null;
  const record = visual as { sentence?: unknown; phrase?: unknown; cue?: unknown; hint?: unknown };
  const sentenceIndex = typeof record.sentence === "number" ? record.sentence : -1;
  if (!indexes.includes(sentenceIndex)) return null;
  const sentence = sentences[sentenceIndex];
  const phrase = typeof record.phrase === "string" ? record.phrase : "";
  if (!sentence || !phrase || !sentence.text.includes(phrase)) return null;
  const hint = typeof record.hint === "string" ? record.hint : "";
  const asset = getAsset(hint);
  if (!asset || asset.id === "label" || asset.kind === "text") return null;
  return {
    sentenceIndex,
    phrase,
    cue: record.cue === "at" ? "at" : "after",
    assetId: asset.id,
    emphasis: count === 0 ? "primary" : "secondary",
  };
}

/** 用户交来的引用图只在原文里真有这些字时挂上。挂不上就跳过，不改句子。 */
export function attachImageImports(scenes: ScenePlan[], sentences: ScriptSentence[], images: PipelineImage[]): string[] {
  const warnings: string[] = [];
  for (const image of images) {
    const phrase = image.phrase.trim();
    if (!phrase) {
      warnings.push("有一张引用图片没有标注原文，没有放进画面。");
      continue;
    }
    const sentence = sentences.find((item) => item.text.includes(phrase));
    if (!sentence) {
      warnings.push(`引用图片没有对上原文里的「${phrase}」，没有放进画面。`);
      continue;
    }
    const scene = scenes.find((item) => item.sentenceIndexes.includes(sentence.index));
    if (!scene) continue;
    if (scene.visuals.some((item) => item.imageSrc && item.phrase === phrase)) continue;
    scene.visuals.push({
      sentenceIndex: sentence.index,
      phrase,
      cue: image.cue === "at" ? "at" : "after",
      emphasis: "primary",
      imageSrc: image.src,
      imageName: image.name?.trim() || "引用图片",
      imageWidth: image.width,
      imageHeight: image.height,
      reveal: image.reveal ?? "fly",
    });
    for (const visual of scene.visuals) {
      if (!visual.imageSrc) visual.emphasis = "secondary";
    }
  }
  return warnings;
}

export function planFromModelOrLocal(
  sentences: ScriptSentence[],
  payload: unknown,
): { scenes: ScenePlan[]; generatedBy: "mock" | "llm"; warnings: string[] } {
  try {
    return {
      scenes: scenesFromModel(sentences, payload),
      generatedBy: "llm",
      warnings: ["模型只建议了场景边界和挂在原文上的素材，没有改写台词。"],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "模型结果不能用";
    return {
      scenes: localScenes(sentences),
      generatedBy: "mock",
      warnings: [`模型结果不能用，已改用本地分镜。${message.slice(0, 180)}`],
    };
  }
}

const SYSTEM = `你是「墨板」的分镜助理。用户已经把原文切成句子。你不能改写、缩短、替换或增删任何字，也不能为了用上某个素材去调整措辞。
你只做两件事：
1. 把连续的弹幕收成场景。弹幕已经是原文的短句，不能合并成另一套措辞。同一段通常共用一个镜头，字幕仍逐条出现。
2. 决定这个场景要不要配已有素材。可以一个都不配。不是每句都要有图。
只输出一个 JSON 对象，不要 Markdown。
格式：{"scenes":[{"sentences":[0,1],"visuals":[{"sentence":1,"phrase":"必须是该句里的连续原文","cue":"after","hint":"clock"}]}]}
sentences 用 0 开始的序号，按顺序覆盖每一句，每句只出现一次，不能跳，不能重排。
phrase 必须是该句原文的连续子串。cue 只能是 "at" 或 "after"。hint 必须是给定素材 id。
不要输出画面标题、书法字或 label。不要提到任何商业白板软件的名字。`;

export async function planScript(
  sentences: ScriptSentence[],
  llm: LlmSettings | null,
  images: PipelineImage[] = [],
): Promise<PlanResult> {
  const fallbackTitle = titleFromSentences(sentences.map((sentence) => sentence.text));
  let scenes: ScenePlan[];
  let generatedBy: PlanResult["generatedBy"] = "mock";
  const warnings: string[] = [];

  if (!llm?.apiKey.trim() || !llm.baseUrl.trim() || !llm.model.trim()) {
    scenes = localScenes(sentences);
    warnings.push("未配置模型密钥，已用本地规则按原文分镜。");
  } else {
    try {
      const listing = sentences.map((sentence) => `${sentence.index}. ${sentence.text}`).join("\n");
      const imageNote = images.length
        ? `\n\n引用图片会按这些原文短语另挂，你不要改句子去迁就它们：${images.map((image) => image.phrase).join("、")}`
        : "";
      const content = await completeChat(
        llm,
        [
          { role: "system", content: SYSTEM },
          { role: "user", content: `素材 id：${assetCatalog()}\n\n原句：\n${listing}${imageNote}` },
        ],
        Math.min(8000, 900 + sentences.length * 220),
      );
      const parsed = planFromModelOrLocal(sentences, parseModelJson(content));
      if (parsed.generatedBy === "llm") {
        const visuals = parsed.scenes.flatMap((scene) => scene.visuals);
        scenes = localScenes(sentences).map((scene) => ({
          ...scene,
          visuals: visuals.filter((visual) => scene.sentenceIndexes.includes(visual.sentenceIndex)).slice(0, 8),
        }));
      } else {
        scenes = parsed.scenes;
      }
      generatedBy = parsed.generatedBy;
      warnings.push(...parsed.warnings);
    } catch (error) {
      const message = error instanceof Error ? error.message : "模型调用失败";
      scenes = localScenes(sentences);
      warnings.push(`模型不可用，已改用本地分镜。${message.slice(0, 180)}`);
    }
  }

  warnings.push(...attachImageImports(scenes, sentences, images));
  return { title: fallbackTitle, scenes, generatedBy, warnings };
}
