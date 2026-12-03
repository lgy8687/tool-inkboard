import type { Beat, CameraGroup, Project } from "./types.ts";
import { applyCameraNudges } from "./timing.ts";

export function groupBeats(project: Project, group: CameraGroup): Beat[] {
  const ids = new Set(group.beatIds);
  return project.beats.filter((beat) => ids.has(beat.id));
}

export function paragraphRange(project: Project, group: CameraGroup): { start: number; end: number } {
  const beats = groupBeats(project, group);
  return { start: beats[0]?.drawStartMs ?? 0, end: beats.at(-1)?.drawEndMs ?? 0 };
}

/** Move and scale a paragraph's subtitles and attached visuals together. */
export function setParagraphRange(project: Project, groupId: string, start: number, end: number): Project {
  if (project.manualBoard || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < 500) {
    throw new Error("请输入有效区间，结束时间需比开始时间至少晚 0.5 秒。");
  }
  if (project.narration && end > project.narration.durationMs + 50) throw new Error("结束时间不能超过口播长度。");
  const index = project.cameraGroups.findIndex((group) => group.id === groupId);
  if (index < 0) throw new Error("找不到段落。");
  const previous = project.cameraGroups[index - 1];
  const following = project.cameraGroups[index + 1];
  if (previous && start < paragraphRange(project, previous).end) throw new Error("开始时间不能早于上一段的结束时间。");
  if (following && end > paragraphRange(project, following).start) throw new Error("结束时间不能晚于下一段的开始时间。");

  const next = structuredClone(project);
  retimeGroup(next, index, start, end, "manual");
  finalize(next);
  return next;
}

function retimeGroup(next: Project, index: number, start: number, end: number, source: "estimate" | "manual"): void {
  const group = next.cameraGroups[index]!;
  const beats = groupBeats(next, group);
  if (!beats.length) throw new Error("段落为空。");
  const old = paragraphRange(next, group);
  const span = Math.max(1, old.end - old.start);
  const map = (time: number) => Math.round(start + (Math.max(old.start, Math.min(old.end, time)) - old.start) / span * (end - start));
  for (const beat of beats) {
    const oldStart = beat.drawStartMs;
    const oldEnd = beat.drawEndMs;
    beat.drawStartMs = map(oldStart);
    beat.drawEndMs = Math.max(beat.drawStartMs + 1, map(oldEnd));
    beat.cameraStartMs = beat === beats[0] ? Math.max(0, start - 300) : beat.drawStartMs;
    beat.pauseMs = 0;
    for (const element of beat.elements) {
      element.drawStartMs = map(element.drawStartMs);
      element.drawEndMs = Math.max(element.drawStartMs + 1, map(element.drawEndMs));
    }
  }
  group.audioRange = { startMs: start, endMs: end, source };
}

function finalize(project: Project): void {
  applyCameraNudges(project.beats, project.cameraGroups);
  project.durationMs = Math.max(project.narration?.durationMs ?? 0, ...project.beats.map((beat) => beat.drawEndMs + beat.pauseMs), 0) + 640;
}

/** Estimate timing from existing paragraph lengths, not speech recognition. */
export function estimateParagraphRanges(project: Project): Project {
  if (!project.narration || project.manualBoard) return project;
  const groups = project.cameraGroups.filter((group) => groupBeats(project, group).length);
  if (!groups.length) return project;
  if (project.narration.durationMs < groups.length * 500) throw new Error("口播过短，无法给每段分配至少 0.5 秒。");
  const next = structuredClone(project);
  const weights = groups.map((group) => Math.max(1, paragraphRange(project, group).end - paragraphRange(project, group).start));
  const remaining = project.narration.durationMs - groups.length * 500;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let start = 0;
  for (let i = 0; i < groups.length; i++) {
    const end = i === groups.length - 1 ? project.narration.durationMs : Math.round(start + 500 + remaining * weights[i]! / total);
    const target = next.cameraGroups.findIndex((group) => group.id === groups[i]!.id);
    retimeGroup(next, target, start, end, "estimate");
    start = end;
  }
  finalize(next);
  return next;
}

/** Adjust a visual independently while keeping it within its paragraph. */
export function setParagraphElementTiming(project: Project, groupId: string, elementId: string, start: number, duration: number): Project {
  const group = project.cameraGroups.find((item) => item.id === groupId);
  if (!group || !Number.isFinite(start) || !Number.isFinite(duration) || duration < 100) throw new Error("请输入有效的出现时间和绘制时长。");
  const range = paragraphRange(project, group);
  if (start < range.start || start + duration > range.end) throw new Error("画面出现时间必须位于本段区间内。");
  const next = structuredClone(project);
  const nextGroup = next.cameraGroups.find((item) => item.id === groupId)!;
  const element = groupBeats(next, nextGroup).flatMap((beat) => beat.elements).find((item) => item.id === elementId);
  if (!element) throw new Error("找不到画面元素。");
  element.drawStartMs = Math.round(start);
  element.drawEndMs = Math.round(start + duration);
  applyCameraNudges(next.beats, next.cameraGroups);
  return next;
}
