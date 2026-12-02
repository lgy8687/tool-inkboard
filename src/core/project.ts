import { assetStroke, getAsset } from "../assets/library.ts";
import { elementSizeForAsset, placeIntoRemainingSpace, refitGroup, relayoutGroup } from "./layout.ts";
import { paperPreset } from "./palette.ts";
import { applyTiming } from "./timing.ts";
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
