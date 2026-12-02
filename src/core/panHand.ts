import type { Camera, Project } from "./types.ts";
import { cameraAt } from "./timing.ts";

/** 换场景时的镜头移动。同一镜头里的轻拉不算。 */
export interface ScenePan {
  /** 0 在这一镜开始移的时刻，1 在下一句开始画的时刻。按时间线性，不套缓动。 */
  progress: number;
  from: Camera;
  to: Camera;
}

export interface PanHandPose {
  /** 手掌中心的屏幕坐标。 */
  x: number;
  y: number;
  /**
   * 画布旋转。本地坐标里手指指向正上方，转过这个角度后指向壁画在屏幕上被推开的方向。
   */
  angle: number;
  alpha: number;
  /** 壁画在屏幕上移动的单位向量。x 向右，y 向下。 */
  slideX: number;
  slideY: number;
}

const ENTER = 0.14;
const LEAVE = 0.18;

/** 手只在推移过程中出现：开头滑入，结尾离开。两端是 0。 */
export function panHandAlpha(progress: number): number {
  if (progress <= 0 || progress >= 1) return 0;
  if (progress < ENTER) return progress / ENTER;
  if (progress > 1 - LEAVE) return (1 - progress) / LEAVE;
  return 1;
}

/**
 * 时间落在「上一镜已经停住、下一镜还没开始画」并且两镜不是同一个场景时，
 * 才算幕布在被推走。
 */
export function scenePanAt(project: Project, timeMs: number): ScenePan | null {
  const beats = project.beats;
  for (let index = 0; index < beats.length - 1; index += 1) {
    const beat = beats[index];
    const next = beats[index + 1];
    if (!beat || !next || beat.cameraGroupId === next.cameraGroupId) continue;
    if (timeMs < next.cameraStartMs || timeMs >= next.drawStartMs) continue;
    const span = Math.max(1, next.drawStartMs - next.cameraStartMs);
    return {
      progress: (timeMs - next.cameraStartMs) / span,
      from: cameraAt(project, next.cameraStartMs),
      to: cameraAt(project, next.drawStartMs),
    };
  }
  return null;
}

/**
 * 手在屏幕边上，顺着壁画被推开的方向挪一段，然后离开。
 * 镜头往哪边看，纸就往反方向滑：镜头向右，手从右侧把纸推向左。
 */
export function panHandPose(
  pan: ScenePan | null,
  rect: { x: number; y: number; w: number; h: number },
): PanHandPose | null {
  if (!pan) return null;
  const alpha = panHandAlpha(pan.progress);
  if (alpha <= 0.02) return null;
  const dx = pan.to.cx - pan.from.cx;
  const dy = pan.to.cy - pan.from.cy;
  const dist = Math.hypot(dx, dy);
  const viewShift = Math.abs(pan.to.viewWidth - pan.from.viewWidth);
  if (dist < 24 && viewShift < 40) return null;

  const slideX = dist > 1 ? -dx / dist : 0;
  const slideY = dist > 1 ? -dy / dist : -1;
  const margin = Math.min(rect.w, rect.h);
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h * 0.62;
  let x = cx - slideX * rect.w * 0.3;
  let y = cy - slideY * rect.h * 0.16;

  // 侧向让开画面中心和底部字幕。水平推移时手落在下侧，竖直推移时手落在一侧。
  let perpX = -slideY;
  let perpY = slideX;
  if (perpY < 0 || (Math.abs(perpY) < 0.25 && perpX < 0)) {
    perpX = -perpX;
    perpY = -perpY;
  }
  x += perpX * rect.w * 0.1;
  y += perpY * rect.h * 0.04;

  const travelT = clamp((pan.progress - 0.12) / 0.68, 0, 1);
  const travel = margin * 0.18 * travelT;
  x += slideX * travel;
  y += slideY * travel;

  const entering = pan.progress < ENTER ? 1 - pan.progress / ENTER : 0;
  x -= slideX * margin * 0.22 * entering;
  y -= slideY * margin * 0.22 * entering;

  const leaving = pan.progress > 1 - LEAVE ? (pan.progress - (1 - LEAVE)) / LEAVE : 0;
  x += slideX * margin * 0.28 * leaving;
  y += slideY * margin * 0.28 * leaving;

  return {
    x,
    y,
    angle: Math.atan2(slideX, -slideY),
    alpha,
    slideX,
    slideY,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
