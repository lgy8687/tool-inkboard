import { elementsBounds } from "./layout.ts";
import type { Beat, Camera, CameraGroup, Project, VectorElement } from "./types.ts";

export const LEAD_MS = 420;
export const TRANSITION_MS = 880;
export const PAUSE_MS = 520;
export const IN_SCENE_PAUSE_MS = 280;
export const TAIL_MS = 640;
export const LIFT_GAP_MS = 200;
export const NUDGE_MS = 520;

export function speakMs(text: string): number {
  const count = Array.from(text.replace(/\s/g, "")).length;
  return clamp(count * 230, 1400, 9000);
}

function isStroke(element: VectorElement): boolean {
  if (element.kind === "image") return false;
  if ((element.reveal ?? "draw") !== "draw") return false;
  if (element.kind === "text") return Boolean(element.text);
  return element.paths.length > 0;
}

function revealDuration(element: VectorElement): number {
  const reveal = element.reveal ?? "draw";
  if (reveal === "fade") return 720;
  if (reveal === "fly") return 880;
  if (reveal === "push") return 800;
  if (element.kind === "text") {
    return clamp(480 + Array.from(element.text ?? "").length * 140, 700, 2800);
  }
  const ink = element.paths.reduce((total, path) => total + path.length, 0);
  return clamp(680 + ink / 8, 820, 2800);
}

function cueFraction(beat: Beat, element: VectorElement): number {
  if (!element.anchor || typeof beat.start !== "number" || typeof beat.end !== "number") return 0.12;
  const span = Math.max(1, beat.end - beat.start);
  const point = element.anchor.cue === "at" ? element.anchor.start : element.anchor.end;
  return clamp((point - beat.start) / span, 0, 0.92);
}

export function applyTiming(beats: Beat[], groups: CameraGroup[]): number {
  let time = 0;
  let previousGroup: string | null = null;
  let previousStrokeEnd = -1_000_000;

  for (let index = 0; index < beats.length; index += 1) {
    const beat = beats[index];
    if (!beat) continue;
    const enteredGroup = beat.cameraGroupId !== previousGroup;
    beat.cameraStartMs = time;
    if (previousGroup === null) time += LEAD_MS;
    else if (enteredGroup) time += TRANSITION_MS;
    beat.drawStartMs = time;

    const speak = speakMs(beat.text);
    const spokenEnd = time + speak;
    const ordered = [...beat.elements].sort((a, b) => cueFraction(beat, a) - cueFraction(beat, b));
    for (const element of ordered) {
      let start = time + Math.round(cueFraction(beat, element) * speak);
      if (isStroke(element) && start < previousStrokeEnd + LIFT_GAP_MS) {
        start = previousStrokeEnd + LIFT_GAP_MS;
      }
      element.drawStartMs = start;
      element.drawEndMs = start + revealDuration(element);
      if (isStroke(element)) previousStrokeEnd = element.drawEndMs;
    }

    const lastEnd = beat.elements.reduce((max, element) => Math.max(max, element.drawEndMs), spokenEnd);
    beat.drawEndMs = lastEnd;
    const next = beats[index + 1];
    const moreInScene = Boolean(next && next.cameraGroupId === beat.cameraGroupId);
    beat.pauseMs = moreInScene ? IN_SCENE_PAUSE_MS : PAUSE_MS;
    time = beat.drawEndMs + beat.pauseMs;
    previousGroup = beat.cameraGroupId;
  }

  applyCameraNudges(beats, groups);
  return time + TAIL_MS;
}

export interface SpeechCue {
  startMs: number;
  endMs: number;
}

/**
 * 用口播时间重排字幕和笔画。
 * 同一场景里的下一条弹幕不推镜头；换段才在下一段开口前轻轻平移。
 */
export function applySpeechCues(beats: Beat[], groups: CameraGroup[], cues: SpeechCue[]): number {
  if (cues.length !== beats.length) {
    throw new Error(`口播 ${cues.length} 段，字幕 ${beats.length} 条。`);
  }
  const panMs = 420;
  for (let index = 0; index < beats.length; index += 1) {
    const beat = beats[index];
    const cue = cues[index];
    if (!beat || !cue) continue;
    const previous = index > 0 ? beats[index - 1] : undefined;
    const entered = !previous || previous.cameraGroupId !== beat.cameraGroupId;
    beat.drawStartMs = cue.startMs;
    beat.drawEndMs = cue.endMs;
    beat.pauseMs = 0;
    if (!previous) beat.cameraStartMs = Math.max(0, cue.startMs - 160);
    else if (entered) beat.cameraStartMs = Math.max(previous.drawStartMs, cue.startMs - panMs);
    else beat.cameraStartMs = cue.startMs;
  }

  let previousStrokeEnd = -1_000_000;
  for (const group of groups) {
    const sceneBeats = group.beatIds
      .map((id) => beats.find((beat) => beat.id === id))
      .filter((beat): beat is Beat => Boolean(beat));
    const sceneEnd = sceneBeats.reduce((max, beat) => Math.max(max, beat.drawEndMs), 0);
    for (const beat of sceneBeats) {
      const speak = Math.max(1, beat.drawEndMs - beat.drawStartMs);
      const ordered = [...beat.elements].sort((a, b) => cueFraction(beat, a) - cueFraction(beat, b));
      for (const element of ordered) {
        let start = beat.drawStartMs + Math.round(cueFraction(beat, element) * speak * 0.92);
        if (isStroke(element) && start < previousStrokeEnd + 120) start = previousStrokeEnd + 120;
        const room = Math.max(280, sceneEnd - start);
        const duration = Math.min(revealDuration(element), room);
        element.drawStartMs = start;
        element.drawEndMs = start + duration;
        if (isStroke(element)) previousStrokeEnd = element.drawEndMs;
      }
    }
  }

  applyCameraNudges(beats, groups);
  const last = cues[cues.length - 1]?.endMs ?? 0;
  return last;
}

/** 同一镜头里后进来的元素，只把景别轻轻拉开，不另起一张。 */
export function applyCameraNudges(beats: Beat[], groups: CameraGroup[]): void {
  for (const group of groups) {
    const elements = group.beatIds.flatMap((beatId) => beats.find((beat) => beat.id === beatId)?.elements ?? []);
    group.introCamera = undefined;
    group.widenAtMs = undefined;
    if (elements.length < 2) continue;
    const firstStart = Math.min(...elements.map((element) => element.drawStartMs));
    const later = elements.filter((element) => element.drawStartMs > firstStart + 180);
    if (later.length === 0) continue;
    const early = elements.filter((element) => element.drawStartMs <= firstStart + 180);
    const earlyBounds = elementsBounds(early);
    if (!earlyBounds) continue;
    const earlyCx = earlyBounds.x + earlyBounds.w / 2;
    const earlyCy = earlyBounds.y + earlyBounds.h / 2;
    const final = group.camera;
    group.introCamera = {
      cx: final.cx + (earlyCx - final.cx) * 0.28,
      cy: final.cy + (earlyCy - final.cy) * 0.28,
      viewWidth: final.viewWidth * 0.92,
    };
    group.widenAtMs = Math.min(...later.map((element) => element.drawStartMs));
  }
}

export function cameraOf(groups: CameraGroup[], beat: Beat): Camera {
  return groups.find((group) => group.id === beat.cameraGroupId)?.camera ?? { cx: 0, cy: 0, viewWidth: 1280 };
}

export function cameraHeld(group: CameraGroup, timeMs: number): Camera {
  if (!group.introCamera || group.widenAtMs === undefined) return group.camera;
  if (timeMs <= group.widenAtMs) return group.introCamera;
  const end = group.widenAtMs + NUDGE_MS;
  if (timeMs >= end) return group.camera;
  const progress = easeInOut((timeMs - group.widenAtMs) / NUDGE_MS);
  return {
    cx: lerp(group.introCamera.cx, group.camera.cx, progress),
    cy: lerp(group.introCamera.cy, group.camera.cy, progress),
    viewWidth: lerp(group.introCamera.viewWidth, group.camera.viewWidth, progress),
  };
}

export function cameraAt(project: Project, timeMs: number): Camera {
  if (project.manualBoard) {
    let previous = project.cameraGroups[0]?.camera ?? { cx: 600, cy: 337.5, viewWidth: 1200 };
    const elements = [...(project.beats[0]?.elements ?? [])].sort((a, b) => a.drawStartMs - b.drawStartMs);
    for (const element of elements) {
      if (!element.camera) continue;
      const end = element.drawStartMs;
      const start = Math.max(0, end - (element.cameraTransitionMs ?? 300));
      if (timeMs < start) return previous;
      if (timeMs < end) {
        const progress = easeInOut((timeMs - start) / Math.max(1, end - start));
        return { cx: lerp(previous.cx, element.camera.cx, progress), cy: lerp(previous.cy, element.camera.cy, progress), viewWidth: lerp(previous.viewWidth, element.camera.viewWidth, progress) };
      }
      previous = element.camera;
    }
    return previous;
  }
  const beats = project.beats;
  const first = beats[0];
  if (!first) return { cx: 0, cy: 0, viewWidth: 1280 };
  const held = (beat: Beat, time: number) => {
    const group = project.cameraGroups.find((item) => item.id === beat.cameraGroupId);
    return group ? cameraHeld(group, time) : { cx: 0, cy: 0, viewWidth: 1280 };
  };
  if (timeMs <= first.drawStartMs) return held(first, timeMs);

  for (let index = 0; index < beats.length; index += 1) {
    const beat = beats[index];
    const next = beats[index + 1];
    if (!beat) break;
    if (!next || timeMs < next.cameraStartMs) return held(beat, timeMs);
    if (timeMs < next.drawStartMs) {
      if (beat.cameraGroupId === next.cameraGroupId) return held(next, timeMs);
      const from = held(beat, beat.drawEndMs);
      const to = held(next, next.drawStartMs);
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
  return last ? held(last, timeMs) : { cx: 0, cy: 0, viewWidth: 1280 };
}

export function beatAt(project: Project, timeMs: number): Beat | null {
  let current: Beat | null = project.beats[0] ?? null;
  for (const beat of project.beats) {
    if (timeMs + 0.001 >= beat.drawStartMs) current = beat;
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
