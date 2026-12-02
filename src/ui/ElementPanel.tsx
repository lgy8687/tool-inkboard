import { memo, useMemo } from "react";
import { assetsForPicker } from "../assets/library.ts";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import type { Project, VectorElement } from "../core/types.ts";

interface ElementPanelProps {
  project: Project;
  beatId: string | null;
  selectedElementId: string | null;
  onSelectElement: (elementId: string) => void;
  onReplace: (elementId: string, assetId: string) => void;
  onResize: (elementId: string, width: number) => void;
  onRelayout: () => void;
  onInsertImage: () => void;
}

export const ElementPanel = memo(function ElementPanel({
  project,
  beatId,
  selectedElementId,
  onSelectElement,
  onReplace,
  onResize,
  onRelayout,
  onInsertImage,
}: ElementPanelProps) {
  const beat = project.beats.find((item) => item.id === beatId) ?? null;
  const shared = beat ? project.beats.filter((item) => item.cameraGroupId === beat.cameraGroupId).length > 1 : false;
  const categories = useMemo(() => {
    const groups = new Map<string, ReturnType<typeof assetsForPicker>>();
    for (const asset of assetsForPicker()) {
      const list = groups.get(asset.category) ?? [];
      list.push(asset);
      groups.set(asset.category, list);
    }
    return [...groups.entries()];
  }, []);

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
          字幕就是这一句原文。笔画跟笔走，引用图片飞入或淡入，不会被描出来。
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
                  categories={categories}
                  onSelect={() => onSelectElement(element.id)}
                  onReplace={(assetId) => onReplace(element.id, assetId)}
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
  categories,
  onSelect,
  onReplace,
  onResize,
}: {
  element: VectorElement;
  index: number;
  active: boolean;
  categories: Array<[string, ReturnType<typeof assetsForPicker>]>;
  onSelect: () => void;
  onReplace: (assetId: string) => void;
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
        <Select value={element.assetId} onValueChange={onReplace}>
          <SelectTrigger aria-label={`替换${element.name}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {element.kind === "image" ? <SelectItem value={element.assetId}>{element.name}</SelectItem> : null}
            <SelectItem value="label">文字</SelectItem>
            {categories.map(([category, assets]) => (
              <SelectGroup key={category}>
                <SelectLabel>{category}</SelectLabel>
                {assets.map((asset) => (
                  <SelectItem key={asset.id} value={asset.id}>
                    {asset.name}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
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
