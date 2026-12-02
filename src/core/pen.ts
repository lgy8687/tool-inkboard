import type { Project, VectorElement } from "./types.ts";

export const LIFT_MS = 240;

export type PenPhase =
  | { mode: "draw"; elementId: string; progress: number }
  | { mode: "lift"; elementId: string; progress: number }
  | { mode: "walk"; fromElementId: string; toElementId: string; progress: number }
  | { mode: "hidden" };

/** 库里的笔画才跟笔。引用图片不是手绘，笔不在上面描。 */
export function isStrokeElement(element: VectorElement): boolean {
  if (element.kind === "image") return false;
  if ((element.reveal ?? "draw") !== "draw") return false;
  if (element.kind === "text") return Boolean(element.text);
  return element.paths.length > 0;
}

export function penPhase(project: Project, timeMs: number): PenPhase {
  const strokes = strokeElements(project);

  for (const element of strokes) {
    if (timeMs >= element.drawStartMs && timeMs < element.drawEndMs) {
      const span = Math.max(1, element.drawEndMs - element.drawStartMs);
      return { mode: "draw", elementId: element.id, progress: (timeMs - element.drawStartMs) / span };
    }
  }

  let lifting: VectorElement | null = null;
  for (const element of strokes) {
    if (timeMs < element.drawEndMs || timeMs >= element.drawEndMs + LIFT_MS) continue;
    if (!lifting || element.drawEndMs > lifting.drawEndMs) lifting = element;
  }
  if (lifting) {
    return {
      mode: "lift",
      elementId: lifting.id,
      progress: (timeMs - lifting.drawEndMs) / LIFT_MS,
    };
  }

  for (const beat of project.beats) {
    const previous = previousBeat(project, beat);
    if (!previous || previous.cameraGroupId === beat.cameraGroupId) continue;
    if (timeMs < beat.cameraStartMs || timeMs >= beat.drawStartMs) continue;
    const arriving = firstElementOfGroup(project, beat.cameraGroupId);
    if (!arriving || !isStrokeElement(arriving)) return { mode: "hidden" };
    const from = lastStrokeBefore(strokes, beat.cameraStartMs);
    if (!from) return { mode: "hidden" };
    const span = Math.max(1, beat.drawStartMs - beat.cameraStartMs);
    return {
      mode: "walk",
      fromElementId: from.id,
      toElementId: arriving.id,
      progress: (timeMs - beat.cameraStartMs) / span,
    };
  }

  return { mode: "hidden" };
}

function strokeElements(project: Project): VectorElement[] {
  const elements: VectorElement[] = [];
  for (const beat of project.beats) {
    for (const element of beat.elements) {
      if (isStrokeElement(element)) elements.push(element);
    }
  }
  return elements;
}

function previousBeat(project: Project, beat: Project["beats"][number]) {
  const index = project.beats.findIndex((item) => item.id === beat.id);
  return index > 0 ? project.beats[index - 1] : undefined;
}

function firstElementOfGroup(project: Project, groupId: string): VectorElement | null {
  const group = project.cameraGroups.find((item) => item.id === groupId);
  if (!group) return null;
  let earliest: VectorElement | null = null;
  for (const beatId of group.beatIds) {
    const beat = project.beats.find((item) => item.id === beatId);
    if (!beat) continue;
    for (const element of beat.elements) {
      if (!earliest || element.drawStartMs < earliest.drawStartMs) earliest = element;
    }
  }
  return earliest;
}

function lastStrokeBefore(strokes: VectorElement[], timeMs: number): VectorElement | null {
  let found: VectorElement | null = null;
  for (const element of strokes) {
    if (element.drawEndMs > timeMs) continue;
    if (!found || element.drawEndMs > found.drawEndMs) found = element;
  }
  return found;
}
