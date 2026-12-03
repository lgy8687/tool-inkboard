import { memo } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Slider } from "@/components/ui/slider";
import type { Project, VectorElement } from "../core/types.ts";

interface ElementPanelProps {
  project: Project;
  beatId: string | null;
  selectedElementId: string | null;
  onSelectElement: (elementId: string) => void;
  onDelete: (elementId: string) => void;
  onDuplicate: (elementId: string) => void;
  onResize: (elementId: string, width: number) => void;
  onRelayout: () => void;
  onEdit: (elementId: string, updates: { rotation?: number; text?: string; stroke?: string }) => void;
  onInsertImage: () => void;
}

export const ElementPanel = memo(function ElementPanel({
  project,
  beatId,
  selectedElementId,
  onSelectElement,
  onDelete,
  onDuplicate,
  onResize,
  onRelayout,
  onEdit,
  onInsertImage,
}: ElementPanelProps) {
  const beat = project.beats.find((item) => item.id === beatId) ?? null;
  const shared = beat ? project.beats.filter((item) => item.cameraGroupId === beat.cameraGroupId).length > 1 : false;

  return (
    <aside className="flex h-80 min-h-0 flex-col border-t border-border bg-card lg:h-full lg:border-t-0 lg:border-l">
      <div className="space-y-1 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium">{project.manualBoard ? "画布元素" : "这一句"}</h2>
          <div className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={onInsertImage} disabled={!beat}>
              插入图片
            </Button>
            <Button variant="ghost" size="sm" onClick={onRelayout} disabled={!beat}>
              重新排版
            </Button>
          </div>
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          {project.manualBoard ? "选择元素后调整大小、颜色和角度。" : "字幕就是这一句原文。选中元素后可以调整、复制或删除。"}
          {!project.manualBoard && shared ? " 这一句和同段的其他句子共用镜头。" : ""}
        </p>
      </div>
      {beat ? (
        <ScrollArea className="min-h-0 flex-1">
          <ul className="space-y-2 px-3 pb-4">
            {beat.elements.length === 0 ? (
              <li className="px-1 text-sm leading-relaxed text-muted-foreground">{project.manualBoard ? "从素材库添加图形，或在上方添加文字。" : "这一句只出字幕，可以插入图片。"}</li>
            ) : null}
            {beat.elements.map((element, index) => (
              <li key={element.id}>
                <ElementCard
                  element={element}
                  index={index}
                  active={element.id === selectedElementId}
                  onSelect={() => onSelectElement(element.id)}
                  onDelete={() => onDelete(element.id)}
                  onDuplicate={() => onDuplicate(element.id)}
                  onResize={(width) => onResize(element.id, width)}
                  onEdit={(updates) => onEdit(element.id, updates)}
                />
              </li>
            ))}
          </ul>
        </ScrollArea>
      ) : (
        <p className="px-3 text-sm text-muted-foreground">先在左边点一句。</p>
      )}
    </aside>
  );
});

function ElementCard({
  element,
  index,
  active,
  onSelect,
  onDelete,
  onDuplicate,
  onResize,
  onEdit,
}: {
  element: VectorElement;
  index: number;
  active: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onResize: (width: number) => void;
  onEdit: (updates: { rotation?: number; text?: string; stroke?: string }) => void;
}) {
  return (
    <article className={`rounded-lg border p-2 ${active ? "border-primary bg-secondary/60" : "border-border"}`}>
      <button type="button" className="flex w-full items-center gap-2 text-left" onClick={onSelect}>
        <Thumbnail element={element} />
        <span className="min-w-0">
          <span className="block text-sm">{index + 1}. {element.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {element.kind === "text"
              ? element.text
              : element.anchor
                ? `${element.anchor.phrase}${element.anchor.cue === "at" ? "时出现" : "之后出现"}`
                : element.kind === "image"
                  ? "引用图片"
                  : element.assetId}
          </span>
        </span>
      </button>
      <div className="mt-2 space-y-2">
        {element.kind === "text" ? <label className="flex items-center gap-2 text-xs">文字
          <input className="min-w-0 flex-1 rounded border px-1 py-1" aria-label="文字内容" value={element.text ?? ""} onChange={(event) => onEdit({ text: event.target.value })} />
        </label> : null}
        <div className="flex gap-3 text-xs">
          <label>旋转 <input aria-label={`${element.name}旋转角度`} className="w-14 rounded border px-1" type="number" value={Math.round(element.rotation * 180 / Math.PI)} onChange={(event) => onEdit({ rotation: Number(event.target.value) * Math.PI / 180 })} /> °</label>
          {element.kind !== "image" ? <label>颜色 <input aria-label={`${element.name}颜色`} type="color" value={/^#[0-9a-f]{6}$/i.test(element.stroke) ? element.stroke : "#242424"} onChange={(event) => onEdit({ stroke: event.target.value })} /></label> : null}
        </div>
        <div className="flex gap-1.5">
          <Button variant="outline" size="sm" className="flex-1" aria-label={`复制${element.name}`} onClick={onDuplicate}>
            复制
          </Button>
          <Button variant="outline" size="sm" className="flex-1 text-primary" aria-label={`删除${element.name}`} onClick={onDelete}>
            删除
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-8 text-[11px] text-muted-foreground">大小</span>
          <Slider
            min={72}
            max={element.kind === "image" ? 680 : 420}
            step={4}
            value={[element.width]}
            onValueChange={(value) => onResize(value[0] ?? element.width)}
            aria-label={`${element.name}的大小`}
          />
        </div>
      </div>
    </article>
  );
}

function Thumbnail({ element }: { element: VectorElement }) {
  if (element.kind === "image" && element.imageSrc) {
    return <img src={element.imageSrc} alt="" className="size-10 shrink-0 rounded-md bg-background object-contain" />;
  }
  if (element.kind === "text") {
    return (
      <span className="grid size-10 shrink-0 place-items-center rounded-md bg-background font-brush text-lg text-foreground">
        {Array.from(element.text ?? "文")[0]}
      </span>
    );
  }
  return (
    <svg viewBox={`0 0 ${element.viewBox} ${element.viewBox}`} className="size-10 shrink-0 rounded-md bg-background p-1" aria-hidden="true">
      {element.paths.map((d, index) => (
        <path key={index} d={d} fill="none" stroke={element.stroke} strokeWidth={element.kind === "arrow" ? 6 : 5} strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </svg>
  );
}
