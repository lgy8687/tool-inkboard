import { useEffect, useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { PALETTE } from "../core/palette.ts";
import { cameraAt } from "../core/timing.ts";
import type { Camera, Project } from "../core/types.ts";
import { panCamera, zoomCamera } from "../core/view.ts";
import { elementScreenRect, frameRect, hitTest, preloadImages, renderFrame, screenToWorld } from "../render/draw.ts";

interface StageProps {
  project: Project;
  playhead: number;
  playing: boolean;
  selectedBeatId: string | null;
  selectedElementId: string | null;
  onSelectElement: (elementId: string | null, beatId?: string) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onMove: (beatId: string, elementId: string, x: number, y: number, refit: boolean) => void;
  onDropAsset?: (assetId: string) => void;
  onSetCamera?: (camera: Camera) => void;
}

interface Viewport {
  width: number;
  height: number;
  cssWidth: number;
  cssHeight: number;
}

function selectionToolbar(
  viewport: Viewport,
  project: Project,
  playhead: number,
  playing: boolean,
  selectedBeatId: string | null,
  selectedElementId: string | null,
  camera: Camera,
): { left: number; top: number; above: boolean } | null {
  if (playing || !selectedBeatId || !selectedElementId || viewport.width === 0 || viewport.cssWidth === 0) return null;
  const element = project.beats.find((item) => item.id === selectedBeatId)?.elements.find((item) => item.id === selectedElementId);
  if (!element) return null;
  const box = elementScreenRect(project, playhead, viewport.width, viewport.height, element, "letterbox", camera);
  const scaleX = viewport.cssWidth / viewport.width;
  const scaleY = viewport.cssHeight / viewport.height;
  const left = box.x * scaleX;
  const top = box.y * scaleY;
  const width = box.w * scaleX;
  const height = box.h * scaleY;
  const above = top > 46;
  return {
    left: Math.max(56, Math.min(left + width / 2, viewport.cssWidth - 56)),
    top: above ? top - 6 : top + height + 6,
    above,
  };
}

type Gesture =
  | { kind: "element"; beatId: string; elementId: string; offsetX: number; offsetY: number; x: number; y: number }
  | { kind: "paper"; lastX: number; lastY: number };

type StageCursor = "grab" | "grabbing" | "default";

export function Stage({ project, playhead, playing, selectedBeatId, selectedElementId, onSelectElement, onDelete, onDuplicate, onMove, onDropAsset, onSetCamera }: StageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const [fontTick, setFontTick] = useState(0);
  const [viewport, setViewport] = useState<Viewport>({ width: 0, height: 0, cssWidth: 0, cssHeight: 0 });
  const [inspect, setInspect] = useState<Camera | null>(null);
  const [cursor, setCursor] = useState<StageCursor>("grab");
  const inspectRef = useRef(inspect);
  const playingRef = useRef(playing);
  const playheadRef = useRef(playhead);
  const projectRef = useRef(project);
  inspectRef.current = inspect;
  playingRef.current = playing;
  playheadRef.current = playhead;
  projectRef.current = project;

  const planned = cameraAt(project, playhead);
  const viewed = playing || !inspect ? planned : inspect;

  useEffect(() => {
    setInspect((current) => (current === null ? current : null));
  }, [playhead, playing, project.id]);

  useEffect(() => {
    let alive = true;
    void document.fonts.ready.then(() => {
      if (alive) setFontTick((value) => value + 1);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    let alive = true;
    void preloadImages(project).then(() => {
      if (alive) setFontTick((value) => value + 1);
    });
    return () => {
      alive = false;
    };
  }, [project]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return;
    const observer = new ResizeObserver(() => {
      const rect = parent.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(2, Math.floor(rect.width * dpr));
      const height = Math.max(2, Math.floor(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const cssWidth = rect.width;
      const cssHeight = rect.height;
      setViewport((current) =>
        current.width === width && current.height === height && current.cssWidth === cssWidth && current.cssHeight === cssHeight
          ? current
          : { width, height, cssWidth, cssHeight },
      );
    });
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    renderFrame(ctx, project, playhead, {
      fit: "letterbox",
      guides: !playing,
      selectedBeatId,
      selectedElementId,
      camera: viewed,
    });
  }, [project, playhead, playing, selectedBeatId, selectedElementId, fontTick, viewport.width, viewport.height, viewed]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent) => {
      if (playingRef.current) return;
      const currentProject = projectRef.current;
      const bounds = canvas.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;
      const sx = ((event.clientX - bounds.left) / bounds.width) * canvas.width;
      const sy = ((event.clientY - bounds.top) / bounds.height) * canvas.height;
      const frame = frameRect(canvas.width, canvas.height, currentProject.aspect.w, currentProject.aspect.h);
      if (sx < frame.x || sy < frame.y || sx > frame.x + frame.w || sy > frame.y + frame.h) return;
      event.preventDefault();
      const ratio = currentProject.aspect.h / currentProject.aspect.w;
      const base = cameraAt(currentProject, playheadRef.current);
      const current = inspectRef.current ?? base;
      const anchor = screenToWorld(currentProject, playheadRef.current, canvas.width, canvas.height, sx, sy, "letterbox", current);
      if (!anchor) return;
      const pixels = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaMode === 2 ? event.deltaY * 400 : event.deltaY;
      const next = zoomCamera(current, base.viewWidth, ratio, anchor, Math.exp(-pixels * 0.0018));
      inspectRef.current = next;
      setInspect(next);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  const toolbar = selectionToolbar(viewport, project, playhead, playing, selectedBeatId, selectedElementId, viewed);

  function rememberCursor(next: StageCursor) {
    setCursor((current) => (current === next ? current : next));
  }

  function dragHasAsset(event: DragEvent<HTMLCanvasElement>): boolean {
  return [...event.dataTransfer.types].includes("application/x-inkboard-asset");
}

function canvasPoint(event: { clientX: number; clientY: number }) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function pointerWorld(event: { clientX: number; clientY: number }) {
    const canvas = canvasRef.current;
    const point = canvasPoint(event);
    if (!canvas || !point) return null;
    return screenToWorld(project, playhead, canvas.width, canvas.height, point.x, point.y, "letterbox", viewed);
  }

  return (
    <div className="relative min-h-[420px] flex-1" style={{ background: PALETTE.desk }}>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 size-full touch-none"
        aria-label="墨板画布"
        style={{ cursor: playing ? "default" : cursor }}
        onPointerDown={(event) => {
          if (event.button !== 0 || playing) return;
          const point = canvasPoint(event);
          const world = pointerWorld(event);
          if (!point || !world) {
            onSelectElement(null);
            return;
          }
          const hit = hitTest(project, playhead, world);
          if (hit) {
            onSelectElement(hit.element.id, hit.beatId);
            gestureRef.current = {
              kind: "element",
              beatId: hit.beatId,
              elementId: hit.element.id,
              offsetX: world.x - hit.element.x,
              offsetY: world.y - hit.element.y,
              x: hit.element.x,
              y: hit.element.y,
            };
            rememberCursor("default");
            event.currentTarget.setPointerCapture(event.pointerId);
            return;
          }
          onSelectElement(null);
          gestureRef.current = { kind: "paper", lastX: point.x, lastY: point.y };
          rememberCursor("grabbing");
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const gesture = gestureRef.current;
          if (!gesture) {
            if (playing) {
              rememberCursor("default");
              return;
            }
            const world = pointerWorld(event);
            const hit = world ? hitTest(project, playhead, world) : null;
            rememberCursor(hit ? "default" : "grab");
            return;
          }
          if (gesture.kind === "element") {
            const world = pointerWorld(event);
            if (!world) return;
            gesture.x = Math.round(world.x - gesture.offsetX);
            gesture.y = Math.round(world.y - gesture.offsetY);
            onMove(gesture.beatId, gesture.elementId, gesture.x, gesture.y, false);
            return;
          }
          const point = canvasPoint(event);
          const canvas = canvasRef.current;
          if (!point || !canvas) return;
          const dx = point.x - gesture.lastX;
          const dy = point.y - gesture.lastY;
          gesture.lastX = point.x;
          gesture.lastY = point.y;
          if (dx === 0 && dy === 0) return;
          const frame = frameRect(canvas.width, canvas.height, project.aspect.w, project.aspect.h);
          const base = cameraAt(project, playhead);
          const next = panCamera(inspectRef.current ?? base, project.aspect.h / project.aspect.w, frame.w, frame.h, dx, dy);
          inspectRef.current = next;
          setInspect(next);
        }}
        onPointerUp={() => {
          const gesture = gestureRef.current;
          gestureRef.current = null;
          rememberCursor(playing ? "default" : "grab");
          if (!gesture || gesture.kind !== "element") return;
          onMove(gesture.beatId, gesture.elementId, gesture.x, gesture.y, true);
        }}
        onPointerCancel={() => {
          gestureRef.current = null;
          rememberCursor(playing ? "default" : "grab");
        }}
        onDragOver={(event) => {
          if (!dragHasAsset(event)) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = "copy";
        }}
        onDrop={(event) => {
          const assetId = event.dataTransfer.getData("application/x-inkboard-asset") || event.dataTransfer.getData("text/plain");
          if (!assetId || !onDropAsset) return;
          event.preventDefault();
          onDropAsset(assetId);
        }}
      />
      {onSetCamera && !playing ? (
        <Button size="sm" variant="secondary" className="absolute right-3 top-3" onClick={() => onSetCamera(viewed)}>
          {selectedElementId ? "为选中元素设置镜头" : "保存初始镜头"}
        </Button>
      ) : null}
      {toolbar ? (
        <div
          role="group"
          aria-label="选中元素"
          className="absolute z-10 flex gap-1 rounded-md border border-border bg-card/95 p-1 shadow-[0_8px_20px_rgba(36,28,22,0.16)]"
          style={{
            left: toolbar.left,
            top: toolbar.top,
            transform: toolbar.above ? "translate(-50%, -100%)" : "translate(-50%, 0)",
          }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <Button size="sm" variant="outline" onClick={onDuplicate}>
            复制
          </Button>
          <Button size="sm" variant="outline" className="text-primary" onClick={onDelete}>
            删除
          </Button>
        </div>
      ) : null}
    </div>
  );
}
