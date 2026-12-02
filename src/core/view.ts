import type { Camera } from "./types.ts";

/** 编辑器里额外的取景。不写进项目，播放和导出都不用它。 */
export interface MuralView {
  /** 加在计划镜头中心上的世界坐标。往右拖纸面时 panX 变小。 */
  panX: number;
  panY: number;
  /**
   * 1 是计划景别。大于 1 拉近（视野变窄），小于 1 拉远。
   * 滚轮向上是拉近。
   */
  zoom: number;
}

export const IDENTITY_VIEW: MuralView = { panX: 0, panY: 0, zoom: 1 };

export const MIN_ZOOM = 0.4;
export const MAX_ZOOM = 3.5;

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function isIdentityView(view: MuralView): boolean {
  return view.panX === 0 && view.panY === 0 && view.zoom === 1;
}

/** 把用户的平移和缩放叠到计划镜头上。纸面跟着指针走，所以平移和拖动方向相反。 */
export function applyMuralView(camera: Camera, view: MuralView): Camera {
  const zoom = clampZoom(view.zoom);
  return {
    cx: camera.cx + view.panX,
    cy: camera.cy + view.panY,
    viewWidth: camera.viewWidth / zoom,
  };
}

/**
 * 指针在画布上移动了多少像素。纸面粘在指针上：
 * 向右拖，画面内容向右，镜头中心向左。
 */
export function panMural(
  view: MuralView,
  camera: Camera,
  aspectRatio: number,
  rectW: number,
  rectH: number,
  dxPx: number,
  dyPx: number,
): MuralView {
  const framed = applyMuralView(camera, view);
  const viewHeight = framed.viewWidth * aspectRatio;
  const worldPerPxX = framed.viewWidth / Math.max(1, rectW);
  const worldPerPxY = viewHeight / Math.max(1, rectH);
  return {
    ...view,
    panX: view.panX - dxPx * worldPerPxX,
    panY: view.panY - dyPx * worldPerPxY,
  };
}

/** 在当前镜头上平移。纸面跟着指针，镜头中心反向移动。 */
export function panCamera(
  camera: Camera,
  aspectRatio: number,
  rectW: number,
  rectH: number,
  dxPx: number,
  dyPx: number,
): Camera {
  return applyMuralView(camera, panMural(IDENTITY_VIEW, camera, aspectRatio, rectW, rectH, dxPx, dyPx));
}

/**
 * 以锚点缩放当前镜头。倍率相对参考视野（计划镜头的 viewWidth），
 * 这样连续滚动会停在上下限，不会越放越没有尽头。
 */
export function zoomCamera(
  camera: Camera,
  referenceWidth: number,
  aspectRatio: number,
  anchor: { x: number; y: number },
  factor: number,
): Camera {
  const currentZoom = Math.max(1, referenceWidth) / Math.max(1, camera.viewWidth);
  const nextZoom = clampZoom(currentZoom * factor);
  const step = nextZoom / currentZoom;
  return applyMuralView(camera, zoomMural(IDENTITY_VIEW, camera, aspectRatio, anchor, step));
}

/**
 * 以世界坐标里的锚点缩放，让指针下面的那一点留在原地。
 * nextZoom 是绝对倍率，不是增量。
 */
export function zoomMural(
  view: MuralView,
  camera: Camera,
  aspectRatio: number,
  anchor: { x: number; y: number },
  nextZoom: number,
): MuralView {
  const before = applyMuralView(camera, view);
  const zoom = clampZoom(nextZoom);
  const afterWidth = camera.viewWidth / zoom;
  const beforeHeight = before.viewWidth * aspectRatio;
  const afterHeight = afterWidth * aspectRatio;
  const beforeLeft = before.cx - before.viewWidth / 2;
  const beforeTop = before.cy - beforeHeight / 2;
  const fx = (anchor.x - beforeLeft) / before.viewWidth;
  const fy = (anchor.y - beforeTop) / beforeHeight;
  const afterLeft = anchor.x - fx * afterWidth;
  const afterTop = anchor.y - fy * afterHeight;
  return {
    panX: afterLeft + afterWidth / 2 - camera.cx,
    panY: afterTop + afterHeight / 2 - camera.cy,
    zoom,
  };
}
