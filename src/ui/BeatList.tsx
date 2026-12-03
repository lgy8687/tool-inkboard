import { memo } from "react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Project, VectorElement } from "../core/types.ts";
import { formatTime } from "../core/timing.ts";

interface BeatListProps {
  project: Project;
  selectedBeatId: string | null;
  libraryOpen: boolean;
  onToggleLibrary: () => void;
  onSelect: (beatId: string) => void;
}

export const BeatList = memo(function BeatList({ project, selectedBeatId, libraryOpen, onToggleLibrary, onSelect }: BeatListProps) {
  const beats = new Map(project.beats.map((beat) => [beat.id, beat]));
  return (
    <aside className="flex h-72 min-h-0 flex-col border-b border-border bg-card lg:h-full lg:border-r lg:border-b-0">
      <div className="space-y-2 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-medium">原文</h2>
          <Button size="sm" variant={libraryOpen ? "default" : "outline"} aria-expanded={libraryOpen} onClick={onToggleLibrary}>
            素材
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {project.cameraGroups.length} 个场景 · {project.beats.length} 句
        </p>
        <details className="rounded-md bg-secondary/50 px-2 py-1.5">
          <summary className="cursor-pointer text-xs text-muted-foreground">查看全文。弹幕按一口气切，不会改写</summary>
          <p className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap text-xs leading-relaxed">{project.script}</p>
        </details>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <div className="space-y-3 px-2 pb-3">
          {project.cameraGroups.map((group, sceneIndex) => {
            const shared = group.beatIds.length > 1;
            return (
              <section key={group.id} className={`space-y-1 rounded-md ${group.beatIds.includes(selectedBeatId ?? "") ? "bg-secondary/30" : ""}`}>
                <h3 className="px-1 text-[11px] tracking-wide text-muted-foreground">
                  段落 {sceneIndex + 1}
                  {shared ? " · 一组画面" : ""}
                </h3>
                <ol className="space-y-1">
                  {group.beatIds.map((beatId) => {
                    const beat = beats.get(beatId);
                    if (!beat) return null;
                    const active = beat.id === selectedBeatId;
                    return (
                      <li key={beat.id}>
                        <button
                          type="button"
                          onClick={() => onSelect(beat.id)}
                          className={`w-full rounded-md px-2 py-2 text-left transition-colors ${
                            active ? "bg-secondary ring-1 ring-primary/40" : "hover:bg-secondary/70"
                          }`}
                          aria-current={active ? "true" : undefined}
                        >
                          <span className="flex items-start gap-2">
                            <span
                              className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] ${
                                active ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"
                              }`}
                            >
                              {beat.index + 1}
                            </span>
                            <span className="line-clamp-3 text-sm leading-snug">{beat.text}</span>
                          </span>
                          <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 pl-7 text-[11px] text-muted-foreground">
                            <span>{formatTime(beat.drawStartMs)}</span>
                            {beat.elements.length === 0 ? <span>只出字幕</span> : beat.elements.map((element) => (
                              <span key={element.id}>{elementCaption(element)}</span>
                            ))}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </div>
      </ScrollArea>
    </aside>
  );
});

function elementCaption(element: VectorElement): string {
  const phrase = element.anchor?.phrase;
  const when = element.anchor?.cue === "at" ? "时" : "之后";
  if (element.kind === "image") return phrase ? `图 · ${phrase}${when}` : "引用图片";
  if (!phrase) return element.name;
  return `${element.name} · ${phrase}${when}`;
}
