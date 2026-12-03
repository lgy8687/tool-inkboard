import { getAsset } from "../assets/library.ts";
import type { Aspect, Beat, Bounds, Camera, CameraGroup, VectorElement } from "./types.ts";

const ICON = 176;
const FRAME_W = 980;
const FRAME_H = 560;
/** 场景只叠一条边，推镜头时上一景的笔画会露一点，不会整张再出现一次。 */
export const SCENE_GAP = -50;

interface Slot {
  nx: number;
  ny: number;
  scale: number;
}

/** 一个镜头里的位置是构图，不是从左到右排队。 */
const SLOTS: Slot[][] = [
  [{ nx: 0.68, ny: 0.46, scale: 1.32 }],
  [
    { nx: 0.34, ny: 0.36, scale: 1.28 },
    { nx: 0.73, ny: 0.7, scale: 0.76 },
  ],
  [
    { nx: 0.34, ny: 0.4, scale: 1.12 },
    { nx: 0.7, ny: 0.24, scale: 0.68 },
    { nx: 0.68, ny: 0.74, scale: 0.84 },
  ],
  [
    { nx: 0.32, ny: 0.32, scale: 1.08 },
    { nx: 0.7, ny: 0.26, scale: 0.66 },
    { nx: 0.66, ny: 0.72, scale: 0.86 },
    { nx: 0.28, ny: 0.74, scale: 0.7 },
  ],
];

export function outputSize(aspect: Aspect, longSide: number): { width: number; height: number } {
  const even = (value: number) => Math.max(2, Math.round(value / 2) * 2);
  if (aspect.w >= aspect.h) {
    return {
      width: even(longSide),
      height: even((longSide * aspect.h) / aspect.w),
    };
  }
  return {
    height: even(longSide),
    width: even((longSide * aspect.w) / aspect.h),
  };
}

export function unionBounds(boxes: Bounds[]): Bounds {
  const minX = Math.min(...boxes.map((box) => box.x));
  const minY = Math.min(...boxes.map((box) => box.y));
  const maxX = Math.max(...boxes.map((box) => box.x + box.w));
  const maxY = Math.max(...boxes.map((box) => box.y + box.h));
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

export function elementsBounds(elements: VectorElement[]): Bounds | null {
  if (elements.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const element of elements) {
    minX = Math.min(minX, element.x);
    minY = Math.min(minY, element.y);
    maxX = Math.max(maxX, element.x + element.width);
    maxY = Math.max(maxY, element.y + element.height);
  }
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

/** 用项目宽高比包住一块内容。换 9:16 时只改 aspect，取景公式不变。 */
export function frameCamera(box: Bounds, aspect: Aspect): Camera {
  const margin = 110;
  const width = box.w + margin * 2;
  const height = box.h + margin * 2;
  const target = aspect.w / aspect.h;
  const viewWidth = Math.max(width / height > target ? width : height * target, 860);
  return {
    cx: box.x + box.w / 2,
    cy: box.y + box.h / 2,
    viewWidth,
  };
}

function compositionOrder(elements: VectorElement[]): VectorElement[] {
  const score = (element: VectorElement) => {
    if (element.kind === "image" || element.emphasis === "primary") return 0;
    if (element.emphasis === "secondary") return 2;
    return 1;
  };
  return [...elements].sort((a, b) => score(a) - score(b));
}

export function layoutSceneElements(elements: VectorElement[], originX: number, originY: number): Bounds {
  const ordered = compositionOrder(elements);
  const slots = SLOTS[Math.min(SLOTS.length, Math.max(1, ordered.length)) - 1] ?? SLOTS[0];
  ordered.forEach((element, index) => {
    if (ordered.length > 4) {
      const columns = 3;
      const rows = Math.ceil(ordered.length / columns);
      const slot = {
        nx: (index % columns + 0.5) / columns,
        ny: (Math.floor(index / columns) + 0.5) / rows,
        scale: element.kind === "image" ? Math.min(0.46, 1.0 / rows) : Math.min(0.85, 2.2 / rows),
      };
      placeInSlot(element, slot, originX, originY);
      return;
    }
    const slot = slots?.[index] ?? {
      nx: 0.5 + ((index % 2 === 0 ? -1 : 1) * 0.18),
      ny: 0.3 + (index % 3) * 0.22,
      scale: 0.7,
    };
    placeInSlot(element, slot, originX, originY);
  });
  return { x: originX, y: originY, w: FRAME_W, h: FRAME_H };
}

function placeInSlot(element: VectorElement, slot: Slot, originX: number, originY: number): void {
  const base = element.kind === "image" ? 440 : ICON;
  const box = base * slot.scale;
  let width = box;
  let height = box;
  if (element.kind === "image") {
    const aspect = element.width / Math.max(1, element.height);
    if (aspect >= 1) {
      width = box;
      height = box / aspect;
    } else {
      height = box;
      width = box * aspect;
    }
  }
  const cx = originX + slot.nx * FRAME_W;
  const cy = originY + slot.ny * FRAME_H;
  element.width = Math.round(width);
  element.height = Math.round(Math.max(48, height));
  element.x = Math.round(cx - element.width / 2);
  element.y = Math.round(cy - element.height / 2);
  const minX = originX + 16;
  const minY = originY + 16;
  const maxX = originX + FRAME_W - element.width - 16;
  const maxY = originY + FRAME_H - element.height - 16;
  element.x = Math.round(Math.min(maxX, Math.max(minX, element.x)));
  element.y = Math.round(Math.min(maxY, Math.max(minY, element.y)));
}

export function layoutGroups(beats: Beat[], groups: CameraGroup[], aspect: Aspect): void {
  let cursorX = 100;
  const top = 100;
  for (const group of groups) {
    const elements = group.beatIds.flatMap((beatId) => beats.find((beat) => beat.id === beatId)?.elements ?? []);
    const frame = { x: cursorX, y: top, w: FRAME_W, h: FRAME_H };
    if (elements.length > 0) layoutSceneElements(elements, cursorX, top);
    group.camera = frameCamera(frame, aspect);
    group.introCamera = undefined;
    group.widenAtMs = undefined;
    cursorX += FRAME_W + SCENE_GAP;
  }
}

export function refitGroup(beats: Beat[], group: CameraGroup, aspect: Aspect): void {
  const elements = group.beatIds.flatMap((beatId) => beats.find((beat) => beat.id === beatId)?.elements ?? []);
  const bounds = elementsBounds(elements);
  if (!bounds) return;
  const pad = 80;
  group.camera = frameCamera(
    { x: bounds.x - pad, y: bounds.y - pad, w: bounds.w + pad * 2, h: bounds.h + pad * 2 },
    aspect,
  );
  group.introCamera = undefined;
  group.widenAtMs = undefined;
}

export function relayoutGroup(beats: Beat[], group: CameraGroup, aspect: Aspect): void {
  const elements = group.beatIds.flatMap((beatId) => beats.find((beat) => beat.id === beatId)?.elements ?? []);
  const anchor = elementsBounds(elements) ?? {
    x: group.camera.cx - FRAME_W / 2,
    y: group.camera.cy - FRAME_H / 2,
    w: FRAME_W,
    h: FRAME_H,
  };
  if (elements.length > 0) layoutSceneElements(elements, anchor.x, anchor.y);
  group.camera = frameCamera({ x: anchor.x, y: anchor.y, w: FRAME_W, h: FRAME_H }, aspect);
  group.introCamera = undefined;
  group.widenAtMs = undefined;
}

/** 后加的元素填进当前镜头里还空着的位置，不接到一行的末尾。 */
export function placeIntoRemainingSpace(
  beats: Beat[],
  group: CameraGroup,
  element: VectorElement,
  aspect: Aspect,
): void {
  const others = group.beatIds
    .flatMap((beatId) => beats.find((beat) => beat.id === beatId)?.elements ?? [])
    .filter((item) => item.id !== element.id);
  const viewHeight = group.camera.viewWidth * (aspect.h / aspect.w);
  const left = group.camera.cx - group.camera.viewWidth / 2;
  const top = group.camera.cy - viewHeight / 2;
  const spots: Array<[number, number]> = [
    [0.72, 0.3],
    [0.28, 0.72],
    [0.78, 0.7],
    [0.26, 0.28],
    [0.5, 0.22],
    [0.5, 0.78],
    [0.16, 0.5],
    [0.84, 0.5],
  ];
  let bestX = left + 36;
  let bestY = top + 36;
  let bestScore = -Infinity;
  for (const [nx, ny] of spots) {
    const rawX = left + nx * group.camera.viewWidth - element.width / 2;
    const rawY = top + ny * viewHeight - element.height / 2;
    const x = clamp(rawX, left + 28, left + group.camera.viewWidth - element.width - 28);
    const y = clamp(rawY, top + 28, top + viewHeight - element.height - 28);
    const score = clearance(x, y, element.width, element.height, others);
    if (score > bestScore) {
      bestScore = score;
      bestX = x;
      bestY = y;
    }
  }
  element.x = Math.round(bestX);
  element.y = Math.round(bestY);
}

function clearance(x: number, y: number, w: number, h: number, others: VectorElement[]): number {
  if (others.length === 0) return 1000;
  let nearest = Infinity;
  for (const other of others) {
    const dx = Math.abs(x + w / 2 - (other.x + other.width / 2)) - (w + other.width) / 2;
    const dy = Math.abs(y + h / 2 - (other.y + other.height / 2)) - (h + other.height) / 2;
    const separated = dx > 0 || dy > 0;
    const gap = separated ? Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) : Math.min(dx, dy);
    nearest = Math.min(nearest, gap);
  }
  return nearest;
}

export function elementSizeForAsset(assetId: string, label = ""): { width: number; height: number } {
  const asset = getAsset(assetId);
  if (!asset || asset.kind === "text") {
    const chars = Array.from(label);
    const height = 76;
    const width = Math.max(160, chars.length * 68);
    return { width, height };
  }
  return { width: ICON, height: ICON };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
