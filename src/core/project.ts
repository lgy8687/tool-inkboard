import { assetStroke, getAsset } from "../assets/library.ts";
import { elementSizeForAsset, refitGroup, relayoutGroup } from "./layout.ts";
import { paperPreset } from "./palette.ts";
import { PROJECT_VERSION } from "./types.ts";
import type { Project, VectorElement } from "./types.ts";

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
  const nextWidth = clamp(width, 72, 520);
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
    const text = found.element.text || beat.text.replace(/[。！？!?，,、]/gu, "").slice(0, 12);
    const size = elementSizeForAsset("label", text);
    found.element.assetId = "label";
    found.element.name = "文字";
    found.element.kind = "text";
    found.element.paths = [];
    found.element.text = text;
    found.element.stroke = next.ink;
    found.element.width = size.width;
    found.element.height = size.height;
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
