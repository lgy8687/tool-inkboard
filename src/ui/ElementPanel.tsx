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
  onInsertImage,
}: ElementPanelProps) {
  const beat = project.beats.find((item) => item.id === beatId) ?? null;
  const shared = beat ? project.beats.filter((item) => item.cameraGroupId === beat.cameraGroupId).length > 1 : false;

  return (
    <aside className="flex h-80 min-h-0 flex-col border-t border-border bg-card lg:h-full lg:border-t-0 lg:border-l">
      <div className="space-y-1 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium">这一句</h2>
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
          字幕就是这一句原文。笔画由笔尖跟着描，引用图片飞入或淡入。选中后可以删除或复制；要换素材，先删除，再从左边的「素材」加上。
          {shared ? " 这一句和同段的其他句子共用镜头。" : ""}
        </p>
      </div>
      {beat ? (
        <ScrollArea className="min-h-0 flex-1">
          <ul className="space-y-2 px-3 pb-4">
            {beat.elements.length === 0 ? (
              <li className="px-1 text-sm leading-relaxed text-muted-foreground">这一句只出字幕。需要的话可以插入图片，挂在原文的某几个字上。</li>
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
}: {
  element: VectorElement;
  index: number;
  active: boolean;
  onSelect: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onResize: (width: number) => void;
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
