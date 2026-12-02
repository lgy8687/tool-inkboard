import { PALETTE, resolvePaper, type PaperPreset } from "../core/palette.ts";
import type { Camera, Project, VectorElement } from "../core/types.ts";
import { cameraAt, subtitleAt } from "../core/timing.ts";

export type FitMode = "letterbox" | "fill";

export interface RenderOptions {
  fit: FitMode;
  guides?: boolean;
  selectedBeatId?: string | null;
  selectedElementId?: string | null;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const BRUSH = '"Ma Shan Zheng", "KaiTi", "STKaiti", "Songti SC", "SimSun", "WenQuanYi Micro Hei", serif';
const SANS = '"WenQuanYi Micro Hei", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans SC", sans-serif';

const pathCache = new Map<string, SVGPathElement>();
const fiberCache = new Map<string, HTMLCanvasElement>();
let measureCtx: CanvasRenderingContext2D | null = null;

function measureInk(font: string, text: string): number {
  if (!measureCtx) {
    measureCtx = document.createElement("canvas").getContext("2d");
  }
  if (!measureCtx) return Array.from(text).length * 16;
  measureCtx.font = font;
  return measureCtx.measureText(text).width;
}

function svgPath(d: string): SVGPathElement {
  let element = pathCache.get(d);
  if (!element) {
    element = document.createElementNS("http://www.w3.org/2000/svg", "path");
    element.setAttribute("d", d);
    pathCache.set(d, element);
  }
  return element;
}

function pathLength(d: string): number {
  try {
    return svgPath(d).getTotalLength();
  } catch {
    return 0;
  }
}

/**
 * 低频纤维，不是逐像素噪点。墨水画在纹理上面，H.264 也不容易把纸纹压成麻点。
 */
function paperTexture(preset: PaperPreset): HTMLCanvasElement {
  const key = `${preset.id}:${preset.fiber}:${preset.density}:${preset.grain}`;
  const cached = fiberCache.get(key);
  if (cached) return cached;
  const size = 320;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  context.lineCap = "round";
  let seed = 2166136261;
  for (const char of key) {
    seed ^= char.codePointAt(0) ?? 0;
    seed = Math.imul(seed, 16777619);
  }
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const fibers = Math.round(52 * preset.density);
  for (let index = 0; index < fibers; index += 1) {
    const y = rand() * size;
    const x = -24 + rand() * 36;
    const length = 80 + rand() * 170;
    const bend = (rand() - 0.5) * 16;
    const alpha = (0.045 + rand() * 0.07) * preset.grain;
    context.beginPath();
    context.moveTo(x, y);
    context.quadraticCurveTo(x + length * 0.5, y + bend, x + length, y + bend * 0.3);
    context.strokeStyle = `rgba(${preset.fiber}, ${alpha.toFixed(3)})`;
    context.lineWidth = 0.9 + rand() * 1.2;
    context.stroke();
  }
  const specks = Math.round(14 * preset.density);
  for (let index = 0; index < specks; index += 1) {
    const alpha = (0.035 + rand() * 0.05) * preset.grain;
    context.fillStyle = `rgba(${preset.fiber}, ${alpha.toFixed(3)})`;
    context.beginPath();
    context.ellipse(rand() * size, rand() * size, 0.7 + rand() * 1.5, 0.5 + rand() * 1.1, 0, 0, Math.PI * 2);
    context.fill();
  }
  fiberCache.set(key, canvas);
  return canvas;
}

export function frameRect(width: number, height: number, aspectW: number, aspectH: number): Rect {
  const target = aspectW / aspectH;
  const current = width / Math.max(1, height);
  if (current > target) {
    const h = height;
    const w = h * target;
    return { x: (width - w) / 2, y: 0, w, h };
  }
  const w = width;
  const h = w / target;
  return { x: 0, y: (height - h) / 2, w, h };
}

export function renderFrame(
  ctx: CanvasRenderingContext2D,
  project: Project,
  timeMs: number,
  options: RenderOptions,
): void {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const rect = options.fit === "letterbox" ? frameRect(width, height, project.aspect.w, project.aspect.h) : { x: 0, y: 0, w: width, h: height };
  const paper = resolvePaper(project);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = options.fit === "letterbox" ? PALETTE.desk : paper.color;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  roundedClip(ctx, rect, options.fit === "letterbox" ? 18 : 0);
  ctx.fillStyle = paper.color;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  const pattern = ctx.createPattern(paperTexture(paper), "repeat");
  if (pattern) {
    ctx.fillStyle = pattern;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
  }
  const vignette = ctx.createRadialGradient(
    rect.x + rect.w / 2,
    rect.y + rect.h / 2,
    rect.w * 0.2,
    rect.x + rect.w / 2,
    rect.y + rect.h / 2,
    rect.w * 0.72,
  );
  vignette.addColorStop(0, "rgba(90, 60, 30, 0)");
  vignette.addColorStop(1, paper.vignette);
  ctx.fillStyle = vignette;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  const camera = cameraAt(project, timeMs);
  ctx.save();
  applyCamera(ctx, camera, rect, project.aspect.h / project.aspect.w);
  let nib: { x: number; y: number } | null = null;
  for (const beat of project.beats) {
    for (const element of beat.elements) {
      const progress = elementProgress(element, timeMs);
      if (progress <= 0) continue;
      drawElement(ctx, element, progress);
      if (progress < 1) {
        const point = pointOnElement(element, progress);
        if (point) nib = point;
      }
    }
  }
  if (options.guides && options.selectedBeatId) {
    const beat = project.beats.find((item) => item.id === options.selectedBeatId);
    if (beat) drawGuides(ctx, beat.elements, camera, rect, options.selectedElementId ?? null);
  }
  ctx.restore();

  if (nib) {
    const screen = worldToScreen(camera, rect, project.aspect.h / project.aspect.w, nib.x, nib.y);
    ctx.beginPath();
    ctx.fillStyle = project.accent;
    ctx.arc(screen.x, screen.y, Math.max(4, rect.w * 0.006), 0, Math.PI * 2);
    ctx.fill();
  }
  drawSubtitle(ctx, subtitleAt(project, timeMs), rect);
  ctx.restore();
}

export function screenToWorld(
  project: Project,
  timeMs: number,
  canvasWidth: number,
  canvasHeight: number,
  sx: number,
  sy: number,
  fit: FitMode,
): { x: number; y: number } | null {
  const rect = fit === "letterbox" ? frameRect(canvasWidth, canvasHeight, project.aspect.w, project.aspect.h) : { x: 0, y: 0, w: canvasWidth, h: canvasHeight };
  if (sx < rect.x || sy < rect.y || sx > rect.x + rect.w || sy > rect.y + rect.h) return null;
  const camera = cameraAt(project, timeMs);
  const ratio = project.aspect.h / project.aspect.w;
  const viewHeight = camera.viewWidth * ratio;
  const left = camera.cx - camera.viewWidth / 2;
  const top = camera.cy - viewHeight / 2;
  return {
    x: left + ((sx - rect.x) / rect.w) * camera.viewWidth,
    y: top + ((sy - rect.y) / rect.h) * viewHeight,
  };
}

export function hitTest(project: Project, beatId: string, world: { x: number; y: number }) {
  const beat = project.beats.find((item) => item.id === beatId);
  if (!beat) return null;
  for (let index = beat.elements.length - 1; index >= 0; index -= 1) {
    const element = beat.elements[index];
    if (!element) continue;
    if (world.x >= element.x && world.x <= element.x + element.width && world.y >= element.y && world.y <= element.y + element.height) {
      return element;
    }
  }
  return null;
}

function elementProgress(element: VectorElement, timeMs: number): number {
  if (timeMs <= element.drawStartMs) return 0;
  if (timeMs >= element.drawEndMs) return 1;
  return (timeMs - element.drawStartMs) / Math.max(1, element.drawEndMs - element.drawStartMs);
}

function drawElement(ctx: CanvasRenderingContext2D, element: VectorElement, progress: number): void {
  if (element.kind === "text") {
    drawText(ctx, element, progress);
    return;
  }
  const lengths = element.paths.map(pathLength);
  const total = lengths.reduce((sum, length) => sum + length, 0) || 1;
  let remaining = total * Math.min(1, progress);
  ctx.save();
  ctx.translate(element.x, element.y);
  ctx.rotate(element.rotation);
  ctx.scale(element.width / element.viewBox, element.height / element.viewBox);
  ctx.lineWidth = element.strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = element.stroke;
  for (let index = 0; index < element.paths.length; index += 1) {
    const length = lengths[index] ?? 0;
    const d = element.paths[index];
    if (!d || remaining <= 0.5) break;
    try {
      const path = new Path2D(d);
      if (remaining >= length - 0.5) {
        ctx.setLineDash([]);
        ctx.stroke(path);
      } else {
        ctx.setLineDash([remaining, length + 2]);
        ctx.lineDashOffset = 0;
        ctx.stroke(path);
      }
    } catch {
      // 坏路径跳过，不打断整帧。
    }
    remaining -= length;
  }
  ctx.restore();
}

function drawText(ctx: CanvasRenderingContext2D, element: VectorElement, progress: number): void {
  const chars = Array.from(element.text ?? "");
  const count = Math.max(1, Math.ceil(chars.length * progress));
  const shown = chars.slice(0, count).join("");
  const fontSize = element.height * 0.78;
  ctx.save();
  ctx.font = `${fontSize}px ${BRUSH}`;
  ctx.fillStyle = element.stroke;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(shown, element.x, element.y + element.height / 2);
  ctx.restore();
}

function pointOnElement(element: VectorElement, progress: number): { x: number; y: number } | null {
  if (element.kind === "text") {
    const fontSize = element.height * 0.78;
    const chars = Array.from(element.text ?? "");
    const count = Math.max(1, Math.ceil(chars.length * progress));
    const shown = chars.slice(0, count).join("");
    return {
      x: element.x + measureInk(`${fontSize}px ${BRUSH}`, shown),
      y: element.y + element.height / 2,
    };
  }
  const lengths = element.paths.map(pathLength);
  const total = lengths.reduce((sum, length) => sum + length, 0) || 1;
  let distance = total * Math.min(0.999, progress);
  for (let index = 0; index < element.paths.length; index += 1) {
    const length = lengths[index] ?? 0;
    const d = element.paths[index];
    if (!d) continue;
    if (distance <= length) {
      try {
        const point = svgPath(d).getPointAtLength(Math.max(0, distance));
        return localToWorld(element, point.x, point.y);
      } catch {
        return null;
      }
    }
    distance -= length;
  }
  return null;
}

function localToWorld(element: VectorElement, x: number, y: number): { x: number; y: number } {
  const sx = element.width / element.viewBox;
  const sy = element.height / element.viewBox;
  const px = x * sx;
  const py = y * sy;
  const cos = Math.cos(element.rotation);
  const sin = Math.sin(element.rotation);
  return { x: element.x + px * cos - py * sin, y: element.y + px * sin + py * cos };
}

function drawGuides(
  ctx: CanvasRenderingContext2D,
  elements: VectorElement[],
  camera: Camera,
  rect: Rect,
  selectedId: string | null,
): void {
  ctx.save();
  ctx.lineWidth = (2.2 * camera.viewWidth) / Math.max(1, rect.w);
  for (const element of elements) {
    ctx.strokeStyle = element.id === selectedId ? "#a33b32" : "rgba(36, 28, 22, 0.35)";
    ctx.setLineDash(element.id === selectedId ? [] : [8, 6]);
    ctx.strokeRect(element.x, element.y, element.width, element.height);
  }
  ctx.restore();
}

function drawSubtitle(ctx: CanvasRenderingContext2D, text: string, rect: Rect): void {
  if (!text) return;
  const fontSize = Math.max(16, rect.h * 0.038);
  ctx.save();
  ctx.font = `500 ${fontSize}px ${SANS}`;
  const maxWidth = rect.w * 0.84;
  const lines = wrapText(ctx, text, maxWidth).slice(0, 2);
  const lineHeight = fontSize * 1.35;
  const padX = fontSize * 0.7;
  const padY = fontSize * 0.42;
  const widest = Math.max(...lines.map((line) => ctx.measureText(line).width), 0);
  const boxW = Math.min(maxWidth, widest + padX * 2);
  const boxH = lines.length * lineHeight + padY * 2;
  const x = rect.x + (rect.w - boxW) / 2;
  const y = rect.y + rect.h * 0.9 - boxH;
  ctx.fillStyle = "rgba(36, 28, 22, 0.82)";
  roundRect(ctx, x, y, boxW, boxH, 10);
  ctx.fill();
  ctx.fillStyle = "#f7f1e4";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  lines.forEach((line, index) => {
    ctx.fillText(line, rect.x + rect.w / 2, y + padY + lineHeight * index + lineHeight / 2);
  });
  ctx.restore();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let current = "";
  for (const char of chars) {
    const next = current + char;
    if (current && ctx.measureText(next).width > maxWidth) {
      lines.push(current);
      current = char;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [text];
}

function applyCamera(ctx: CanvasRenderingContext2D, camera: Camera, rect: Rect, aspectRatio: number): void {
  const viewHeight = camera.viewWidth * aspectRatio;
  const left = camera.cx - camera.viewWidth / 2;
  const top = camera.cy - viewHeight / 2;
  ctx.translate(rect.x, rect.y);
  ctx.scale(rect.w / camera.viewWidth, rect.h / viewHeight);
  ctx.translate(-left, -top);
}

function worldToScreen(camera: Camera, rect: Rect, aspectRatio: number, x: number, y: number): { x: number; y: number } {
  const viewHeight = camera.viewWidth * aspectRatio;
  const left = camera.cx - camera.viewWidth / 2;
  const top = camera.cy - viewHeight / 2;
  return {
    x: rect.x + ((x - left) / camera.viewWidth) * rect.w,
    y: rect.y + ((y - top) / viewHeight) * rect.h,
  };
}

function roundedClip(ctx: CanvasRenderingContext2D, rect: Rect, radius: number): void {
  ctx.beginPath();
  roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
  ctx.clip();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number): void {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
