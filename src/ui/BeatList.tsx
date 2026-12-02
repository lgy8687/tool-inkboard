import { memo } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { Project } from "../core/types.ts";
import { formatTime } from "../core/timing.ts";

interface BeatListProps {
  project: Project;
  selectedBeatId: string | null;
  onSelect: (beatId: string) => void;
}

export const BeatList = memo(function BeatList({ project, selectedBeatId, onSelect }: BeatListProps) {
  return (
    <aside className="flex h-64 min-h-0 flex-col border-b border-border bg-card lg:h-full lg:border-r lg:border-b-0">
      <div className="flex items-baseline justify-between px-3 py-2.5">
        <h2 className="text-sm font-medium">节拍</h2>
        <span className="text-xs text-muted-foreground">{project.beats.length} 拍</span>
      </div>
      <ScrollArea className="min-h-0 flex-1">
        <ol className="space-y-1 px-2 pb-3">
          {project.beats.map((beat) => {
            const active = beat.id === selectedBeatId;
            const shared = project.beats.some((other) => other.id !== beat.id && other.cameraGroupId === beat.cameraGroupId);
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
                  <span className="flex items-center gap-2">
                    <span className={`grid size-5 shrink-0 place-items-center rounded-full text-[11px] ${active ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground"}`}>
                      {beat.index + 1}
                    </span>
                    <span className="line-clamp-2 text-sm leading-snug">{beat.text}</span>
                  </span>
                  <span className="mt-1 flex items-center gap-2 pl-7 text-[11px] text-muted-foreground">
                    <span>{formatTime(beat.drawStartMs)}</span>
                    <span>{beat.elements.length} 个元素</span>
                    {shared ? <span>同镜</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </ScrollArea>
    </aside>
  );
});
