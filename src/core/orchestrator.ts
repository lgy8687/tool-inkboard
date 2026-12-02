import type { IdFactory } from "./ids.ts";
import { createIdFactory } from "./ids.ts";
import { splitScript } from "./ingest.ts";
import { elementSizeForAsset, layoutGroups } from "./layout.ts";
import { getAsset, assetStroke } from "../assets/library.ts";
import { DEFAULT_ASPECT, DEFAULT_FPS, DEFAULT_PAPER_ID, PALETTE, paperPreset } from "./palette.ts";
import { planScript } from "./planner.ts";
import { applyTiming } from "./timing.ts";
import type { Aspect, Beat, BeatAnnotation, CameraGroup, LlmSettings, Project, VectorElement } from "./types.ts";
import { PROJECT_VERSION } from "./types.ts";

export interface PipelineOptions {
  llm?: LlmSettings | null;
  seed?: number;
  aspect?: Aspect;
  fps?: number;
}

/**
 * 文案进，项目文档出。
 * 这一层不碰 React。以后接 MCP 时，工具只调用 runPipeline 和 project.ts 里的修改函数。
 */
export async function runPipeline(script: string, options: PipelineOptions = {}): Promise<Project> {
  const sentences = splitScript(script);
  if (sentences.length === 0) throw new Error("文案是空的。");
  const ids = createIdFactory(options.seed ?? 1);
  const aspect = options.aspect ?? DEFAULT_ASPECT;
  const plan = await planScript(sentences, options.llm ?? null);
  const { beats, groups } = buildBeats(sentences, plan.annotations, ids);
  layoutGroups(beats, groups, aspect);
  const durationMs = applyTiming(beats);
  return {
    version: PROJECT_VERSION,
    id: ids("project"),
    title: plan.title,
    script: script.trim(),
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

function buildBeats(
  sentences: string[],
  annotations: BeatAnnotation[],
  ids: IdFactory,
): { beats: Beat[]; groups: CameraGroup[] } {
  const beats: Beat[] = sentences.map((text, index) => {
    const annotation = annotations[index] ?? { concepts: [], label: text, sameFrameAsPrevious: false };
    return {
      id: ids("beat"),
      index,
      text,
      cameraGroupId: "",
      cameraStartMs: 0,
      drawStartMs: 0,
      drawEndMs: 0,
      pauseMs: 0,
      elements: buildElements(annotation, ids),
    };
  });

  const groups: CameraGroup[] = [];
  let current: CameraGroup | null = null;
  for (let index = 0; index < beats.length; index += 1) {
    const beat = beats[index];
    const annotation = annotations[index];
    if (!beat || !annotation) continue;
    const share = Boolean(current && annotation.sameFrameAsPrevious && current.beatIds.length < 3);
    if (!current || !share) {
      current = { id: ids("cam"), beatIds: [], camera: { cx: 0, cy: 0, viewWidth: 1280 } };
      groups.push(current);
    }
    current.beatIds.push(beat.id);
    beat.cameraGroupId = current.id;
  }
  return { beats, groups };
}

function buildElements(annotation: BeatAnnotation, ids: IdFactory): VectorElement[] {
  const elements: VectorElement[] = [];
  for (const concept of annotation.concepts) {
    const asset = concept.hint ? getAsset(concept.hint) : undefined;
    if (!asset || asset.kind === "text") continue;
    const size = elementSizeForAsset(asset.id);
    elements.push({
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
      drawStartMs: 0,
      drawEndMs: 0,
    });
  }
  const labelSize = elementSizeForAsset("label", annotation.label);
  elements.push({
    id: ids("el"),
    assetId: "label",
    name: "文字",
    kind: "text",
    x: 0,
    y: 0,
    width: labelSize.width,
    height: labelSize.height,
    rotation: 0,
    paths: [],
    viewBox: 100,
    stroke: PALETTE.ink,
    strokeWidth: 3,
    text: annotation.label,
    drawStartMs: 0,
    drawEndMs: 0,
  });
  return elements;
}
