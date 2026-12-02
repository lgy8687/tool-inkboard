import { getAsset } from "../assets/library.ts";
import { makeLabel, titleFromSentences } from "./ingest.ts";
import { assetCatalog, completeChat, parseModelJson } from "./llm.ts";
import { conceptsFromText, placeholderId } from "./matcher.ts";
import type { BeatAnnotation, Concept, LlmSettings } from "./types.ts";

/** 两句都很短时并进同一个镜头，并且不连成三拍以上。 */
export const SHORT_BEAT_CHARS = 12;

export interface PlanResult {
  title: string;
  annotations: BeatAnnotation[];
  generatedBy: "mock" | "llm";
  warnings: string[];
}

export function mockAnnotations(sentences: string[]): BeatAnnotation[] {
  const annotations: BeatAnnotation[] = [];
  for (let index = 0; index < sentences.length; index += 1) {
    const text = sentences[index] ?? "";
    const concepts = conceptsFromText(text);
    let sameFrameAsPrevious = false;
    if (index > 0) {
      const previous = annotations[index - 1];
      const previousText = sentences[index - 1] ?? "";
      const previousLength = Array.from(previousText).length;
      const length = Array.from(text).length;
      sameFrameAsPrevious = Boolean(
        previous &&
          !previous.sameFrameAsPrevious &&
          previousLength <= SHORT_BEAT_CHARS &&
          length <= SHORT_BEAT_CHARS &&
          previous.concepts.length + concepts.length <= 6,
      );
    }
    annotations.push({
      concepts,
      label: makeLabel(text),
      sameFrameAsPrevious,
    });
  }
  return annotations;
}

function sanitizeConcepts(raw: unknown, text: string): Concept[] {
  if (!Array.isArray(raw)) return conceptsFromText(text);
  const concepts: Concept[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as { term?: unknown; hint?: unknown };
    const hint = typeof record.hint === "string" ? record.hint.trim() : "";
    const asset = hint ? getAsset(hint) : undefined;
    if (!asset || asset.id === "label") continue;
    if (concepts.some((concept) => concept.hint === asset.id)) continue;
    const term = typeof record.term === "string" && record.term.trim() ? record.term.trim() : asset.name;
    concepts.push({ term, hint: asset.id });
    if (concepts.length >= 3) break;
  }
  if (concepts.length === 0) return conceptsFromText(text);
  if (concepts.length === 1) {
    const extra = conceptsFromText(text).find((concept) => concept.hint !== concepts[0]?.hint);
    concepts.push(extra ?? { term: "占位", hint: placeholderId(text, 1) });
  }
  return concepts;
}

function annotationsFromModel(sentences: string[], payload: unknown): { title: string; annotations: BeatAnnotation[] } {
  if (!payload || typeof payload !== "object") throw new Error("模型 JSON 不是对象");
  const record = payload as { title?: unknown; beats?: unknown };
  if (!Array.isArray(record.beats) || record.beats.length !== sentences.length) {
    const got = Array.isArray(record.beats) ? record.beats.length : 0;
    throw new Error(`模型返回 ${got} 拍，文案是 ${sentences.length} 拍`);
  }
  const annotations: BeatAnnotation[] = record.beats.map((item, index) => {
    const beat = item && typeof item === "object" ? (item as { concepts?: unknown; label?: unknown; sameFrameAsPrevious?: unknown }) : {};
    const text = sentences[index] ?? "";
    const labelRaw = typeof beat.label === "string" ? beat.label.trim() : "";
    const label = Array.from(labelRaw || makeLabel(text)).slice(0, 12).join("");
    return {
      concepts: sanitizeConcepts(beat.concepts, text),
      label: label || makeLabel(text),
      sameFrameAsPrevious: index > 0 && beat.sameFrameAsPrevious === true,
    };
  });
  const titleRaw = typeof record.title === "string" ? record.title.trim() : "";
  const title = Array.from(titleRaw || titleFromSentences(sentences)).slice(0, 16).join("");
  return { title, annotations };
}

const SYSTEM = `你是「墨板」的分镜助理。用户已经把文案切成节拍。你只为每一拍挑选画面，不能改写台词，不能增删节拍。
只输出一个 JSON 对象，不要 Markdown。
格式：{"title":"不超过16字","beats":[{"concepts":[{"term":"闹钟","hint":"clock"}],"label":"不超过12字","sameFrameAsPrevious":false}]}
每拍 2 到 3 个概念。hint 必须是给定素材 id。没有合适素材时用 shape-circle、shape-square、shape-triangle 或 shape-diamond。
sameFrameAsPrevious 只在这一拍和上一拍都很短、应该留在同一镜头里依次画完时为 true。第一拍必须是 false。
不要提到任何商业白板软件的名字。`;

export async function planScript(sentences: string[], llm: LlmSettings | null): Promise<PlanResult> {
  const fallbackTitle = titleFromSentences(sentences);
  if (!llm?.apiKey.trim() || !llm.baseUrl.trim() || !llm.model.trim()) {
    return {
      title: fallbackTitle,
      annotations: mockAnnotations(sentences),
      generatedBy: "mock",
      warnings: ["未配置模型密钥，已用本地规则排版。"],
    };
  }
  try {
    const listing = sentences.map((text, index) => `${index + 1}. ${text}`).join("\n");
    const content = await completeChat(
      llm,
      [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: `素材 id：${assetCatalog()}\n\n节拍：\n${listing}`,
        },
      ],
      Math.min(8000, 700 + sentences.length * 380),
    );
    const parsed = annotationsFromModel(sentences, parseModelJson(content));
    return {
      title: parsed.title,
      annotations: parsed.annotations,
      generatedBy: "llm",
      warnings: ["模型只挑选了素材。画面来自本地素材库，播放时不会再改。"],
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "模型调用失败";
    return {
      title: fallbackTitle,
      annotations: mockAnnotations(sentences),
      generatedBy: "mock",
      warnings: [`模型不可用，已改用本地规则。${message.slice(0, 180)}`],
    };
  }
}
