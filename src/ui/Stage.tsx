import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { PALETTE } from "../core/palette.ts";
import type { Project } from "../core/types.ts";
import { elementScreenRect, hitTest, preloadImages, renderFrame, screenToWorld } from "../render/draw.ts";

interface StageProps {
  project: Project;
  playhead: number;
  playing: boolean;
  selectedBeatId: string | null;
  selectedElementId: string | null;
  onSelectElement: (elementId: string | null) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onMove: (elementId: string, x: number, y: number, refit: boolean) => void;
  onDropAsset?: (assetId: string) => void;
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
): { left: number; top: number; above: boolean } | null {
  if (playing || !selectedBeatId || !selectedElementId || viewport.width === 0 || viewport.cssWidth === 0) return null;
  const element = project.beats.find((item) => item.id === selectedBeatId)?.elements.find((item) => item.id === selectedElementId);
  if (!element) return null;
  const box = elementScreenRect(project, playhead, viewport.width, viewport.height, element, "letterbox");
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

interface Drag {
  elementId: string;
  offsetX: number;
  offsetY: number;
  x: number;
  y: number;
}

export function Stage({ project, playhead, playing, selectedBeatId, selectedElementId, onSelectElement, onDelete, onDuplicate, onMove, onDropAsset }: StageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [fontTick, setFontTick] = useState(0);
  const [viewport, setViewport] = useState<Viewport>({ width: 0, height: 0, cssWidth: 0, cssHeight: 0 });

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
    });
  }, [project, playhead, playing, selectedBeatId, selectedElementId, fontTick, viewport.width, viewport.height]);

  const toolbar = selectionToolbar(viewport, project, playhead, playing, selectedBeatId, selectedElementId);

  function dragHasAsset(event: DragEvent<HTMLCanvasElement>): boolean {
  return [...event.dataTransfer.types].includes("application/x-inkboard-asset");
}

function pointerWorld(event: PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = ((event.clientX - rect.left) / rect.width) * canvas.width;
    const sy = ((event.clientY - rect.top) / rect.height) * canvas.height;
    return screenToWorld(project, playhead, canvas.width, canvas.height, sx, sy, "letterbox");
  }

  return (
    <div className="relative min-h-[420px] flex-1" style={{ background: PALETTE.desk }}>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 size-full touch-none"
        aria-label="墨板画布"
        onPointerDown={(event) => {
          if (playing || !selectedBeatId) return;
          const world = pointerWorld(event);
          if (!world) {
            onSelectElement(null);
            return;
          }
          const hit = hitTest(project, selectedBeatId, world);
          if (!hit) {
            onSelectElement(null);
            return;
          }
          onSelectElement(hit.id);
          dragRef.current = {
            elementId: hit.id,
            offsetX: world.x - hit.x,
            offsetY: world.y - hit.y,
            x: hit.x,
            y: hit.y,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const drag = dragRef.current;
          if (!drag || !selectedBeatId) return;
          const world = pointerWorld(event);
          if (!world) return;
          drag.x = Math.round(world.x - drag.offsetX);
          drag.y = Math.round(world.y - drag.offsetY);
          onMove(drag.elementId, drag.x, drag.y, false);
        }}
        onPointerUp={() => {
          const drag = dragRef.current;
          dragRef.current = null;
          if (!drag) return;
          onMove(drag.elementId, drag.x, drag.y, true);
        }}
        onPointerCancel={() => {
          dragRef.current = null;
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
