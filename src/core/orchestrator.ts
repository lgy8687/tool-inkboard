import { assetStroke, getAsset } from "../assets/library.ts";
import type { IdFactory } from "./ids.ts";
import { createIdFactory } from "./ids.ts";
import { splitSentences } from "./ingest.ts";
import { elementSizeForAsset, layoutGroups } from "./layout.ts";
import { DEFAULT_ASPECT, DEFAULT_FPS, DEFAULT_PAPER_ID, PALETTE, paperPreset } from "./palette.ts";
import { planScript, type ScenePlan, type VisualSpec } from "./planner.ts";
import { applyTiming } from "./timing.ts";
import type { Aspect, Beat, CameraGroup, LlmSettings, PipelineImage, Project, TextAnchor, VectorElement } from "./types.ts";
import { PROJECT_VERSION } from "./types.ts";

export interface PipelineOptions {
  llm?: LlmSettings | null;
  seed?: number;
  aspect?: Aspect;
  fps?: number;
  /** 不传就从首句截一个项目名。不会写到画布上。 */
  title?: string;
  source?: string;
  /** 文章里的引用图。短语对上原文才放进对应场景。 */
  images?: PipelineImage[];
}

/**
 * 原文进，项目文档出。
 * 先按原文断句、收成场景，再决定要不要配图。不会改写台词。
 */
export async function runPipeline(script: string, options: PipelineOptions = {}): Promise<Project> {
  if (!script.trim()) throw new Error("文案是空的。");
  const sentences = splitSentences(script);
  if (sentences.length === 0) throw new Error("文案是空的。");
  const ids = createIdFactory(options.seed ?? 1);
  const aspect = options.aspect ?? DEFAULT_ASPECT;
  const images = options.images ?? [];
  const plan = await planScript(sentences, options.llm ?? null, images);
  const { beats, groups } = buildDocument(script, sentences, plan.scenes, ids);
  layoutGroups(beats, groups, aspect);
  const durationMs = applyTiming(beats, groups);
  const title = options.title?.trim() || plan.title;
  return {
    version: PROJECT_VERSION,
    id: ids("project"),
    title,
    script,
    source: options.source?.trim() || undefined,
    aspect,
    fps: options.fps ?? DEFAULT_FPS,
    paper: paperPreset(DEFAULT_PAPER_ID)?.color ?? PALETTE.paper,
    paperId: DEFAULT_PAPER_ID,
    ink: PALETTE.ink,
    accent: PALETTE.accent,
    beats,
    cameraGroups: groups,
    durationMs,
    generatedBy: plan.generatedBy,
    warnings: plan.warnings,
  };
}

function buildDocument(
  script: string,
  sentences: ReturnType<typeof splitSentences>,
  scenes: ScenePlan[],
  ids: IdFactory,
): { beats: Beat[]; groups: CameraGroup[] } {
  const beats: Beat[] = sentences.map((sentence) => ({
    id: ids("beat"),
    index: sentence.index,
    text: sentence.text,
    start: sentence.start,
    end: sentence.end,
    cameraGroupId: "",
    cameraStartMs: 0,
    drawStartMs: 0,
    drawEndMs: 0,
    pauseMs: 0,
    elements: [],
  }));

  const groups: CameraGroup[] = [];
  for (const scene of scenes) {
    const group: CameraGroup = {
      id: ids("cam"),
      beatIds: [],
      camera: { cx: 0, cy: 0, viewWidth: 1280 },
    };
    for (const index of scene.sentenceIndexes) {
      const beat = beats[index];
      if (!beat) continue;
      beat.cameraGroupId = group.id;
      group.beatIds.push(beat.id);
    }
    for (const visual of scene.visuals) {
      const beat = beats[visual.sentenceIndex];
      if (!beat) continue;
      const anchor = anchorFor(script, beat, visual.phrase, visual.cue);
      if (!anchor) continue;
      const element = visual.imageSrc ? imageElement(visual, anchor, ids) : strokeElement(visual, anchor, ids);
      if (element) beat.elements.push(element);
    }
    if (group.beatIds.length > 0) groups.push(group);
  }

  for (const beat of beats) {
    if (beat.cameraGroupId) continue;
    const group: CameraGroup = {
      id: ids("cam"),
      beatIds: [beat.id],
      camera: { cx: 0, cy: 0, viewWidth: 1280 },
    };
    beat.cameraGroupId = group.id;
    groups.push(group);
  }
  return { beats, groups };
}

function anchorFor(script: string, beat: Beat, phrase: string, cue: TextAnchor["cue"]): TextAnchor | null {
  if (!phrase || typeof beat.start !== "number") return null;
  const local = beat.text.indexOf(phrase);
  if (local < 0) return null;
  const start = beat.start + local;
  const end = start + phrase.length;
  if (script.slice(start, end) !== phrase) return null;
  return { start, end, phrase, cue };
}

function strokeElement(visual: VisualSpec, anchor: TextAnchor, ids: IdFactory): VectorElement | null {
  if (!visual.assetId) return null;
  const asset = getAsset(visual.assetId);
  if (!asset || asset.kind === "text") return null;
  const size = elementSizeForAsset(asset.id);
  return {
    id: ids("el"),
    assetId: asset.id,
    name: asset.name,
    kind: asset.kind,
    x: 0,
    y: 0,
    width: size.width,
    height: size.height,
    rotation: 0,
    paths: [...asset.paths],
    viewBox: asset.viewBox,
    stroke: assetStroke(asset, PALETTE.ink, PALETTE.accent),
    strokeWidth: asset.strokeWidth,
    reveal: "draw",
    anchor,
    emphasis: visual.emphasis,
    drawStartMs: 0,
    drawEndMs: 0,
  };
}

function imageElement(visual: VisualSpec, anchor: TextAnchor, ids: IdFactory): VectorElement | null {
  if (!visual.imageSrc) return null;
  const sourceWidth = visual.imageWidth && visual.imageWidth > 0 ? visual.imageWidth : 16;
  const sourceHeight = visual.imageHeight && visual.imageHeight > 0 ? visual.imageHeight : 9;
  const width = 420;
  const height = Math.max(48, Math.round(width * (sourceHeight / sourceWidth)));
  return {
    id: ids("el"),
    assetId: "cited-image",
    name: visual.imageName || "引用图片",
    kind: "image",
    x: 0,
    y: 0,
    width,
    height,
    rotation: 0,
    paths: [],
    viewBox: 100,
    stroke: PALETTE.ink,
    strokeWidth: 0,
    reveal: visual.reveal ?? "fly",
    imageSrc: visual.imageSrc,
    anchor,
    emphasis: "primary",
    drawStartMs: 0,
    drawEndMs: 0,
  };
}
