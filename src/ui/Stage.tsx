import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from "react";
import { PALETTE } from "../core/palette.ts";
import type { Project } from "../core/types.ts";
import { hitTest, preloadImages, renderFrame, screenToWorld } from "../render/draw.ts";

interface StageProps {
  project: Project;
  playhead: number;
  playing: boolean;
  selectedBeatId: string | null;
  selectedElementId: string | null;
  onSelectElement: (elementId: string | null) => void;
  onMove: (elementId: string, x: number, y: number, refit: boolean) => void;
  onDropAsset?: (assetId: string) => void;
}

interface Drag {
  elementId: string;
  offsetX: number;
  offsetY: number;
  x: number;
  y: number;
}

export function Stage({ project, playhead, playing, selectedBeatId, selectedElementId, onSelectElement, onMove, onDropAsset }: StageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const [fontTick, setFontTick] = useState(0);
  const [sizeTick, setSizeTick] = useState(0);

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
        setSizeTick((value) => value + 1);
      }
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
  }, [project, playhead, playing, selectedBeatId, selectedElementId, fontTick, sizeTick]);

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
    </div>
  );
}
