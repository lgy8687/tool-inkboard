import { describe, expect, it } from "vitest";
import { panHandAlpha, panHandPose, scenePanAt } from "./panHand.ts";
import { runPipeline } from "./orchestrator.ts";
import { SAMPLE_SCRIPT } from "./sample.ts";
import { cameraAt } from "./timing.ts";
import type { Camera } from "./types.ts";
import { IDENTITY_VIEW, MAX_ZOOM, MIN_ZOOM, applyMuralView, panCamera, panMural, zoomCamera, zoomMural } from "./view.ts";
import { WRITING_TILT, markerTilt } from "../render/marker.ts";

const RECT = { x: 0, y: 0, w: 1600, h: 900 };

describe("笔的姿势", () => {
  it("固定斜向右上，不跟着路径切线转", () => {
    expect(markerTilt()).toBe(WRITING_TILT);
    expect(WRITING_TILT).toBeGreaterThan(0.8);
    expect(WRITING_TILT).toBeLessThan(1.25);
    const upright = { x: Math.sin(WRITING_TILT), y: -Math.cos(WRITING_TILT) };
    expect(upright.x).toBeGreaterThan(0.7);
    expect(upright.y).toBeLessThan(-0.4);
  });
});

describe("编辑器里拖动壁画", () => {
  const planned: Camera = { cx: 400, cy: 200, viewWidth: 1000 };
  const aspect = 9 / 16;

  it("向右拖纸面时镜头往左，内容跟着指针走", () => {
    const view = panMural(IDENTITY_VIEW, planned, aspect, 800, 450, 80, 0);
    expect(view.panX).toBeCloseTo(-100);
    expect(view.panY).toBe(0);
    expect(applyMuralView(planned, view).cx).toBeCloseTo(300);
  });

  it("向下拖纸面时镜头往上", () => {
    const view = panMural(IDENTITY_VIEW, planned, aspect, 800, 450, 0, 40);
    const worldPerPxY = (1000 * aspect) / 450;
    expect(view.panY).toBeCloseTo(-40 * worldPerPxY);
    expect(applyMuralView(planned, view).cy).toBeLessThan(planned.cy);
  });

  it("没有拖过时镜头就是计划镜头", () => {
    expect(applyMuralView(planned, IDENTITY_VIEW)).toEqual(planned);
  });

  it("缩放时指针下的那一点留在原地，倍率有上下限", () => {
    const anchor = { x: 620, y: 80 };
    const before = applyMuralView(planned, IDENTITY_VIEW);
    const beforeHeight = before.viewWidth * aspect;
    const fx = (anchor.x - (before.cx - before.viewWidth / 2)) / before.viewWidth;
    const fy = (anchor.y - (before.cy - beforeHeight / 2)) / beforeHeight;
    const zoomed = zoomMural(IDENTITY_VIEW, planned, aspect, anchor, 2);
    const after = applyMuralView(planned, zoomed);
    const afterHeight = after.viewWidth * aspect;
    expect(after.viewWidth).toBeCloseTo(500);
    expect((anchor.x - (after.cx - after.viewWidth / 2)) / after.viewWidth).toBeCloseTo(fx);
    expect((anchor.y - (after.cy - afterHeight / 2)) / afterHeight).toBeCloseTo(fy);

    expect(zoomMural(IDENTITY_VIEW, planned, aspect, anchor, 100).zoom).toBe(MAX_ZOOM);
    expect(zoomMural(IDENTITY_VIEW, planned, aspect, anchor, 0.01).zoom).toBe(MIN_ZOOM);
  });

  it("查看镜头是绝对位置，计划镜头重排不会把它拉回去", () => {
    const looked = panCamera(planned, aspect, 800, 450, 160, 0);
    expect(looked.cx).toBeCloseTo(planned.cx - 200);
    const refit = { cx: planned.cx + 800, cy: planned.cy, viewWidth: planned.viewWidth * 1.06 };
    expect(looked.cx).toBeLessThan(refit.cx - 400);
    const anchor = { x: looked.cx, y: looked.cy };
    let camera = looked;
    for (let step = 0; step < 12; step += 1) camera = zoomCamera(camera, planned.viewWidth, aspect, anchor, 1.4);
    expect(planned.viewWidth / camera.viewWidth).toBeCloseTo(MAX_ZOOM);
    camera = looked;
    for (let step = 0; step < 12; step += 1) camera = zoomCamera(camera, planned.viewWidth, aspect, anchor, 0.7);
    expect(planned.viewWidth / camera.viewWidth).toBeCloseTo(MIN_ZOOM);
  });
});

describe("换场景时的推手", () => {
  it("只在场景之间的推移里出现，方向跟着壁画被推开的方向", async () => {
    const project = await runPipeline(SAMPLE_SCRIPT, { llm: null });
    const entrance = project.beats.find((beat, index) => {
      const previous = project.beats[index - 1];
      return Boolean(previous && previous.cameraGroupId !== beat.cameraGroupId && beat.drawStartMs > beat.cameraStartMs);
    });
    expect(entrance).toBeTruthy();
    if (!entrance) return;

    expect(scenePanAt(project, entrance.cameraStartMs - 30)).toBeNull();
    expect(scenePanAt(project, entrance.drawStartMs)).toBeNull();
    expect(scenePanAt(project, entrance.drawStartMs + 40)).toBeNull();

    const midTime = (entrance.cameraStartMs + entrance.drawStartMs) / 2;
    const pan = scenePanAt(project, midTime);
    expect(pan).toBeTruthy();
    if (!pan) return;
    expect(pan.progress).toBeGreaterThan(0.45);
    expect(pan.progress).toBeLessThan(0.55);
    expect(pan.to.cx).toBeGreaterThan(pan.from.cx);
    expect(cameraAt(project, midTime).cx).toBeGreaterThan(pan.from.cx);
    expect(cameraAt(project, midTime).cx).toBeLessThan(pan.to.cx);

    const early = panHandPose({ ...pan, progress: 0.04 }, RECT);
    const middle = panHandPose({ ...pan, progress: 0.5 }, RECT);
    const later = panHandPose({ ...pan, progress: 0.7 }, RECT);
    const leaving = panHandPose({ ...pan, progress: 0.96 }, RECT);
    expect(panHandPose({ ...pan, progress: 0 }, RECT)).toBeNull();
    expect(panHandPose({ ...pan, progress: 1 }, RECT)).toBeNull();
    expect(middle).toBeTruthy();
    expect(early && middle && later && leaving).toBeTruthy();
    if (!early || !middle || !later || !leaving) return;
    expect(middle.alpha).toBe(1);
    expect(early.alpha).toBeLessThan(middle.alpha);
    expect(leaving.alpha).toBeLessThan(0.4);
    expect(early.x).toBeGreaterThan(RECT.w / 2);
    expect(later.x).toBeLessThan(early.x);
    expect(middle.slideX).toBeLessThan(0);

    const sameScene = project.beats.find((beat, index) => {
      const previous = project.beats[index - 1];
      return Boolean(previous && previous.cameraGroupId === beat.cameraGroupId);
    });
    expect(sameScene).toBeTruthy();
    if (sameScene) {
      expect(scenePanAt(project, (sameScene.cameraStartMs + sameScene.drawStartMs) / 2)).toBeNull();
    }

    const stroke = project.beats.flatMap((beat) => beat.elements).find((element) => element.paths.length > 0);
    expect(stroke).toBeTruthy();
    if (stroke) expect(scenePanAt(project, (stroke.drawStartMs + stroke.drawEndMs) / 2)).toBeNull();
  });

  it("镜头往下看时，手从下方把壁画往上推，推完就消失", () => {
    const pan = {
      progress: 0.5,
      from: { cx: 0, cy: 0, viewWidth: 1200 },
      to: { cx: 0, cy: 500, viewWidth: 1200 },
    };
    const pose = panHandPose(pan, RECT);
    expect(pose).toBeTruthy();
    if (!pose) return;
    expect(pose.slideY).toBeLessThan(0);
    expect(pose.y).toBeGreaterThan(RECT.h * 0.55);
    expect(pose.angle).toBeCloseTo(0, 5);
    expect(panHandAlpha(0)).toBe(0);
    expect(panHandAlpha(1)).toBe(0);
    expect(panHandAlpha(0.5)).toBe(1);

    const nudged = panHandPose(
      { progress: 0.5, from: { cx: 0, cy: 0, viewWidth: 1000 }, to: { cx: 8, cy: 4, viewWidth: 1010 } },
      RECT,
    );
    expect(nudged).toBeNull();
  });
});
