import { getAsset } from "../assets/library.ts";
import type { Aspect, Beat, Bounds, Camera, CameraGroup, VectorElement } from "./types.ts";

const ICON = 176;
const GAP = 36;
const PAD = 32;
const GROUP_GAP = 480;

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

export function layoutBeatElements(elements: VectorElement[], originX: number, originY: number): Bounds {
  const icons = elements.filter((element) => element.kind !== "text");
  const texts = elements.filter((element) => element.kind === "text");
  const columns = Math.min(3, Math.max(1, icons.length));
  const gridWidth = columns * ICON + Math.max(0, columns - 1) * GAP;
  const text = texts[0];
  const textWidth = text ? text.width : 0;
  const contentWidth = Math.max(gridWidth, textWidth);
  let y = originY + PAD;
  if (text) {
    text.x = originX + PAD + (contentWidth - text.width) / 2;
    text.y = y;
    y += text.height + GAP;
  }
  icons.forEach((element, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const rowCount = Math.min(columns, icons.length - row * columns);
    const rowWidth = rowCount * ICON + Math.max(0, rowCount - 1) * GAP;
    const rowX = originX + PAD + (contentWidth - rowWidth) / 2;
    element.x = rowX + column * (ICON + GAP);
    element.y = y + row * (ICON + GAP);
    element.width = ICON;
    element.height = ICON;
  });
  const rows = Math.max(1, Math.ceil(icons.length / columns));
  const iconBlock = icons.length === 0 ? 0 : rows * ICON + (rows - 1) * GAP;
  const textBlock = text ? text.height + GAP : 0;
  return {
    x: originX,
    y: originY,
    w: contentWidth + PAD * 2,
    h: PAD + textBlock + iconBlock + PAD,
  };
}

export function layoutGroups(beats: Beat[], groups: CameraGroup[], aspect: Aspect): void {
  let cursorX = 120;
  const top = 140;
  for (const group of groups) {
    const boxes: Bounds[] = [];
    let x = cursorX;
    for (const beatId of group.beatIds) {
      const beat = beats.find((item) => item.id === beatId);
      if (!beat) continue;
      const box = layoutBeatElements(beat.elements, x, top);
      boxes.push(box);
      x += box.w + 72;
    }
    if (boxes.length === 0) continue;
    const bounds = unionBounds(boxes);
    group.camera = frameCamera(bounds, aspect);
    cursorX = bounds.x + bounds.w + GROUP_GAP;
  }
}

export function refitGroup(beats: Beat[], group: CameraGroup, aspect: Aspect): void {
  const elements = group.beatIds.flatMap((beatId) => beats.find((beat) => beat.id === beatId)?.elements ?? []);
  const bounds = elementsBounds(elements);
  if (!bounds) return;
  group.camera = frameCamera(bounds, aspect);
}

export function relayoutGroup(beats: Beat[], group: CameraGroup, aspect: Aspect): void {
  const current = group.beatIds.flatMap((beatId) => beats.find((beat) => beat.id === beatId)?.elements ?? []);
  const anchor = elementsBounds(current) ?? { x: 120, y: 140, w: 0, h: 0 };
  let x = anchor.x;
  const boxes: Bounds[] = [];
  for (const beatId of group.beatIds) {
    const beat = beats.find((item) => item.id === beatId);
    if (!beat) continue;
    const box = layoutBeatElements(beat.elements, x, anchor.y);
    boxes.push(box);
    x += box.w + 72;
  }
  if (boxes.length === 0) return;
  group.camera = frameCamera(unionBounds(boxes), aspect);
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
