import { assetStroke, getAsset } from "../assets/library.ts";
import { elementSizeForAsset, placeIntoRemainingSpace, refitGroup, relayoutGroup } from "./layout.ts";
import { paperPreset } from "./palette.ts";
import { applyCameraNudges, applyTiming } from "./timing.ts";
import { PROJECT_VERSION } from "./types.ts";
import type { Project, TextAnchor, VectorElement } from "./types.ts";

export function isProject(value: unknown): value is Project {
  if (!value || typeof value !== "object") return false;
  const project = value as Project;
  return (
    project.version === PROJECT_VERSION &&
    typeof project.title === "string" &&
    Array.isArray(project.beats) &&
    Array.isArray(project.cameraGroups) &&
    typeof project.durationMs === "number" &&
    typeof project.aspect?.w === "number" &&
    typeof project.aspect?.h === "number"
  );
}

function clone(project: Project): Project {
  return structuredClone(project);
}

function findElement(project: Project, beatId: string, elementId: string): { beatIndex: number; element: VectorElement } | null {
  const beatIndex = project.beats.findIndex((beat) => beat.id === beatId);
  if (beatIndex < 0) return null;
  const element = project.beats[beatIndex]?.elements.find((item) => item.id === elementId);
  if (!element) return null;
  return { beatIndex, element };
}

export function moveElement(project: Project, beatId: string, elementId: string, x: number, y: number, refit: boolean): Project {
  const next = clone(project);
  const found = findElement(next, beatId, elementId);
  if (!found) return project;
  found.element.x = Math.round(x);
  found.element.y = Math.round(y);
  if (refit) {
    const group = next.cameraGroups.find((item) => item.id === next.beats[found.beatIndex]?.cameraGroupId);
    if (group) refitGroup(next.beats, group, next.aspect);
  }
  return next;
}

export function resizeElement(project: Project, beatId: string, elementId: string, width: number): Project {
  const next = clone(project);
  const found = findElement(next, beatId, elementId);
  if (!found) return project;
  const nextWidth = clamp(width, found.element.kind === "image" ? 96 : 72, found.element.kind === "image" ? 760 : 520);
  const scale = nextWidth / Math.max(1, found.element.width);
  const centerX = found.element.x + found.element.width / 2;
  const centerY = found.element.y + found.element.height / 2;
  found.element.width = Math.round(nextWidth);
  found.element.height = Math.round(found.element.height * scale);
  found.element.x = Math.round(centerX - found.element.width / 2);
  found.element.y = Math.round(centerY - found.element.height / 2);
  return next;
}

/** 复制时在原位上错开的距离。连续复制会再往外让一格，避免叠在同一点。 */
export const DUPLICATE_NUDGE = 36;

function elementIds(project: Project): Set<string> {
  const ids = new Set<string>();
  for (const beat of project.beats) {
    for (const element of beat.elements) ids.add(element.id);
  }
  return ids;
}

function uniqueElementId(project: Project, preferred?: string): string {
  const used = elementIds(project);
  const requested = preferred?.trim();
  if (requested && !used.has(requested)) return requested;
  let id = "";
  do {
    id = `el_${Math.random().toString(36).slice(2, 10)}`;
  } while (used.has(id));
  return id;
}

function nudgedPosition(elements: VectorElement[], x: number, y: number): { x: number; y: number } {
  let nextX = x;
  let nextY = y;
  for (let step = 0; step < 12; step += 1) {
    nextX += DUPLICATE_NUDGE;
    nextY += DUPLICATE_NUDGE;
    const blocked = elements.some((item) => Math.abs(item.x - nextX) < 8 && Math.abs(item.y - nextY) < 8);
    if (!blocked) return { x: Math.round(nextX), y: Math.round(nextY) };
  }
  return { x: Math.round(nextX), y: Math.round(nextY) };
}

/**
 * 把一笔贴回同一句。锚点、路径、出现时间和描边都保持抄下来的样子，只错开位置。
 * 不重排时间，也不改镜头，免得把这一镜的景别打散。
 */
export function pasteElement(project: Project, beatId: string, source: VectorElement, newId?: string): Project {
  const beatIndex = project.beats.findIndex((beat) => beat.id === beatId);
  if (beatIndex < 0) return project;
  const next = clone(project);
  const beat = next.beats[beatIndex];
  if (!beat) return project;
  const copy = structuredClone(source);
  copy.id = uniqueElementId(next, newId);
  const spot = nudgedPosition(beat.elements, source.x, source.y);
  copy.x = spot.x;
  copy.y = spot.y;
  const after = beat.elements.findIndex((item) => item.id === source.id);
  if (after >= 0) beat.elements.splice(after + 1, 0, copy);
  else beat.elements.push(copy);
  return next;
}

/** 复制当前这一笔，留在同一句。 */
export function duplicateElement(project: Project, beatId: string, elementId: string, newId?: string): Project {
  const found = findElement(project, beatId, elementId);
  if (!found) return project;
  return pasteElement(project, beatId, found.element, newId);
}

/** 从这一句拿掉一笔。字幕、其他笔和镜头都保持原样。 */
export function deleteElement(project: Project, beatId: string, elementId: string): Project {
  const beatIndex = project.beats.findIndex((beat) => beat.id === beatId);
  if (beatIndex < 0) return project;
  const beat = project.beats[beatIndex];
  if (!beat?.elements.some((item) => item.id === elementId)) return project;
  const next = clone(project);
  const target = next.beats[beatIndex];
  if (!target) return project;
  target.elements = target.elements.filter((item) => item.id !== elementId);
  return next;
}

export function replaceElement(project: Project, beatId: string, elementId: string, assetId: string): Project {
  const next = clone(project);
  const found = findElement(next, beatId, elementId);
  if (!found) return project;
  const beat = next.beats[found.beatIndex];
  if (!beat) return project;
  const centerX = found.element.x + found.element.width / 2;
  const centerY = found.element.y + found.element.height / 2;

  if (assetId === "label") {
    const source = found.element.text || found.element.anchor?.phrase || beat.text;
    const text = Array.from(source).slice(0, 24).join("");
    const size = elementSizeForAsset("label", text);
    found.element.assetId = "label";
    found.element.name = "文字";
    found.element.kind = "text";
    found.element.paths = [];
    found.element.text = text;
    found.element.stroke = next.ink;
    found.element.width = size.width;
    found.element.height = size.height;
    found.element.reveal = "draw";
    found.element.imageSrc = undefined;
  } else {
    const asset = getAsset(assetId);
    if (!asset) return project;
    const size = elementSizeForAsset(asset.id);
    found.element.assetId = asset.id;
    found.element.name = asset.name;
    found.element.kind = asset.kind;
    found.element.paths = [...asset.paths];
    found.element.viewBox = asset.viewBox;
    found.element.strokeWidth = asset.strokeWidth;
    found.element.stroke = assetStroke(asset, next.ink, next.accent);
    found.element.text = undefined;
    found.element.reveal = "draw";
    found.element.imageSrc = undefined;
    found.element.width = size.width;
    found.element.height = size.height;
  }
  found.element.x = Math.round(centerX - found.element.width / 2);
  found.element.y = Math.round(centerY - found.element.height / 2);
  const group = next.cameraGroups.find((item) => item.id === beat.cameraGroupId);
  if (group) refitGroup(next.beats, group, next.aspect);
  return next;
}

export function relayoutBeatGroup(project: Project, beatId: string): Project {
  const next = clone(project);
  const beat = next.beats.find((item) => item.id === beatId);
  if (!beat) return project;
  const group = next.cameraGroups.find((item) => item.id === beat.cameraGroupId);
  if (!group) return project;
  relayoutGroup(next.beats, group, next.aspect);
  return next;
}

/**
 * 把素材库里的一笔加到当前这句。不关面板，也可以连续加。
 * 有口播时只把新的一笔排进这句已有的时间里，不重算整片，免得字幕和声音错开。
 */
export function addStroke(project: Project, beatId: string, assetId: string, elementId?: string): Project {
  const asset = getAsset(assetId);
  if (!asset || asset.kind === "text" || asset.paths.length === 0) return project;
  const next = clone(project);
  const target = next.beats.find((item) => item.id === beatId);
  if (!target) return project;
  const phrase = target.text.trim();
  const anchor = phrase ? locateAnchor(next, target, phrase, "at") ?? undefined : undefined;
  const size = elementSizeForAsset(asset.id);
  const element: VectorElement = {
    id: elementId && elementId.trim() ? elementId : `el_${Math.random().toString(36).slice(2, 10)}`,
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
    stroke: assetStroke(asset, next.ink, next.accent),
    strokeWidth: asset.strokeWidth,
    reveal: "draw",
    anchor,
    emphasis: target.elements.length === 0 ? "primary" : "secondary",
    drawStartMs: target.drawStartMs,
    drawEndMs: Math.max(target.drawEndMs, target.drawStartMs + 1),
  };
  target.elements.push(element);
  const group = next.cameraGroups.find((item) => item.id === target.cameraGroupId);
  if (group) {
    placeIntoRemainingSpace(next.beats, group, element, next.aspect);
    refitGroup(next.beats, group, next.aspect);
  }
  if (next.narration) {
    scheduleWithinBeat(target, element);
    applyCameraNudges(next.beats, next.cameraGroups);
  } else {
    next.durationMs = applyTiming(next.beats, next.cameraGroups);
  }
  return next;
}

function scheduleWithinBeat(beat: Project["beats"][number], element: VectorElement): void {
  const speak = Math.max(1, beat.drawEndMs - beat.drawStartMs);
  let start = beat.drawStartMs + Math.round(speak * 0.12);
  const previousEnd = beat.elements
    .filter((item) => item.id !== element.id && item.paths.length > 0 && (item.reveal ?? "draw") === "draw")
    .reduce((max, item) => Math.max(max, item.drawEndMs), beat.drawStartMs);
  if (start < previousEnd + 120) start = previousEnd + 120;
  const room = Math.max(240, beat.drawEndMs - start);
  element.drawStartMs = Math.round(start);
  element.drawEndMs = Math.round(start + Math.min(1100, room));
}

export function insertImage(
  project: Project,
  beatId: string,
  image: {
    src: string;
    name?: string;
    phrase: string;
    cue?: TextAnchor["cue"];
    reveal?: "fade" | "fly" | "push";
    width?: number;
    height?: number;
  },
): Project {
  const phrase = image.phrase.trim();
  const beat = project.beats.find((item) => item.id === beatId);
  if (!phrase || !image.src || !beat || !beat.text.includes(phrase)) return project;
  const next = clone(project);
  const target = next.beats.find((item) => item.id === beatId);
  if (!target) return project;
  const anchor = locateAnchor(next, target, phrase, image.cue === "at" ? "at" : "after");
  if (!anchor) return project;
  const sourceWidth = image.width && image.width > 0 ? image.width : 16;
  const sourceHeight = image.height && image.height > 0 ? image.height : 9;
  const width = 420;
  const element: VectorElement = {
    id: `el_${Math.random().toString(36).slice(2, 10)}`,
    assetId: "cited-image",
    name: image.name?.trim() || "引用图片",
    kind: "image",
    x: 0,
    y: 0,
    width,
    height: Math.max(48, Math.round(width * (sourceHeight / sourceWidth))),
    rotation: 0,
    paths: [],
    viewBox: 100,
    stroke: next.ink,
    strokeWidth: 0,
    reveal: image.reveal ?? "fly",
    imageSrc: image.src,
    anchor,
    emphasis: "primary",
    drawStartMs: 0,
    drawEndMs: 0,
  };
  target.elements.push(element);
  const group = next.cameraGroups.find((item) => item.id === target.cameraGroupId);
  if (group) {
    placeIntoRemainingSpace(next.beats, group, element, next.aspect);
    refitGroup(next.beats, group, next.aspect);
  }
  next.durationMs = applyTiming(next.beats, next.cameraGroups);
  return next;
}

function locateAnchor(project: Project, beat: Project["beats"][number], phrase: string, cue: TextAnchor["cue"]): TextAnchor | null {
  const local = beat.text.indexOf(phrase);
  if (local < 0) return null;
  if (typeof beat.start === "number" && project.script.slice(beat.start, beat.end ?? beat.start) === beat.text) {
    const start = beat.start + local;
    if (project.script.slice(start, start + phrase.length) !== phrase) return null;
    return { start, end: start + phrase.length, phrase, cue };
  }
  const at = project.script.indexOf(beat.text);
  const start = (at >= 0 ? at : 0) + local;
  return { start, end: start + phrase.length, phrase, cue };
}

export function setPaper(project: Project, paperId: string): Project {
  const preset = paperPreset(paperId);
  if (!preset || (project.paperId === preset.id && project.paper === preset.color)) return project;
  const next = clone(project);
  next.paperId = preset.id;
  next.paper = preset.color;
  return next;
}

export function fileBase(title: string): string {
  const safe = title.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return safe || "inkboard";
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
