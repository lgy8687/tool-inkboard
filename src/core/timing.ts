import type { Beat, Camera, CameraGroup, Project, VectorElement } from "./types.ts";

export const LEAD_MS = 420;
export const TRANSITION_MS = 880;
export const PAUSE_MS = 520;
export const TAIL_MS = 640;
const MIN_ELEMENT_MS = 420;

export function speakMs(text: string): number {
  const count = Array.from(text.replace(/\s/g, "")).length;
  return clamp(count * 230, 1600, 9000);
}

function elementWeight(element: VectorElement): number {
  if (element.kind === "text") {
    return 0.8 + Array.from(element.text ?? "").length * 0.16;
  }
  const ink = element.paths.reduce((total, path) => total + path.length, 0);
  return 1.1 + ink / 90;
}

export function applyTiming(beats: Beat[]): number {
  let time = 0;
  let previousGroup: string | null = null;
  for (const beat of beats) {
    const enteredGroup = beat.cameraGroupId !== previousGroup;
    beat.cameraStartMs = time;
    if (previousGroup === null) {
      time += LEAD_MS;
    } else if (enteredGroup) {
      time += TRANSITION_MS;
    }
    beat.drawStartMs = time;
    const weights = beat.elements.map(elementWeight);
    const weightSum = weights.reduce((total, weight) => total + weight, 0) || 1;
    const totalDraw = Math.max(speakMs(beat.text), MIN_ELEMENT_MS * Math.max(1, beat.elements.length));
    for (let index = 0; index < beat.elements.length; index += 1) {
      const element = beat.elements[index];
      if (!element) continue;
      const duration = Math.max(MIN_ELEMENT_MS, Math.round((totalDraw * (weights[index] ?? 1)) / weightSum));
      element.drawStartMs = time;
      element.drawEndMs = time + duration;
      time = element.drawEndMs;
    }
    beat.drawEndMs = time;
    beat.pauseMs = PAUSE_MS;
    time += PAUSE_MS;
    previousGroup = beat.cameraGroupId;
  }
  return time + TAIL_MS;
}

export function cameraOf(groups: CameraGroup[], beat: Beat): Camera {
  return groups.find((group) => group.id === beat.cameraGroupId)?.camera ?? { cx: 0, cy: 0, viewWidth: 1280 };
}

export function cameraAt(project: Project, timeMs: number): Camera {
  const beats = project.beats;
  const first = beats[0];
  if (!first) return { cx: 0, cy: 0, viewWidth: 1280 };
  if (timeMs <= first.drawStartMs) return cameraOf(project.cameraGroups, first);

  for (let index = 0; index < beats.length; index += 1) {
    const beat = beats[index];
    const next = beats[index + 1];
    if (!beat) break;
    if (!next || timeMs < next.cameraStartMs) return cameraOf(project.cameraGroups, beat);
    if (timeMs < next.drawStartMs) {
      const from = cameraOf(project.cameraGroups, beat);
      const to = cameraOf(project.cameraGroups, next);
      if (beat.cameraGroupId === next.cameraGroupId) return to;
      const span = Math.max(1, next.drawStartMs - next.cameraStartMs);
      const progress = easeInOut((timeMs - next.cameraStartMs) / span);
      return {
        cx: lerp(from.cx, to.cx, progress),
        cy: lerp(from.cy, to.cy, progress),
        viewWidth: lerp(from.viewWidth, to.viewWidth, progress),
      };
    }
  }
  const last = beats[beats.length - 1];
  return last ? cameraOf(project.cameraGroups, last) : { cx: 0, cy: 0, viewWidth: 1280 };
}

export function beatAt(project: Project, timeMs: number): Beat | null {
  let current: Beat | null = project.beats[0] ?? null;
  for (const beat of project.beats) {
    if (timeMs >= beat.cameraStartMs) current = beat;
    else break;
  }
  return current;
}

export function subtitleAt(project: Project, timeMs: number): string {
  if (timeMs >= project.durationMs - TAIL_MS / 2) return "";
  return beatAt(project, timeMs)?.text ?? "";
}

export function formatTime(ms: number): string {
  const safe = Math.max(0, ms) / 1000;
  const minutes = Math.floor(safe / 60);
  const seconds = Math.floor(safe % 60);
  const tenth = Math.floor((safe % 1) * 10);
  return `${minutes}:${seconds.toString().padStart(2, "0")}.${tenth}`;
}

function lerp(from: number, to: number, progress: number): number {
  return from + (to - from) * progress;
}

function easeInOut(value: number): number {
  const t = clamp(value, 0, 1);
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
