import { useEffect, useState } from "react";
import type { CameraGroup, Project } from "../core/types.ts";
import { groupBeats, paragraphRange } from "../core/paragraph.ts";
import { AudioWaveform } from "./AudioWaveform.tsx";
import { Button } from "@/components/ui/button";

export function ParagraphPanel({ project, group, playhead, playing, onRange, onPreview, onSeek }: {
  project: Project;
  group: CameraGroup;
  playhead: number;
  playing: boolean;
  onRange: (start: number, end: number) => void;
  onPreview: () => void;
  onSeek: (time: number) => void;
}) {
  const range = paragraphRange(project, group);
  const [start, setStart] = useState(String(range.start / 1000));
  const [end, setEnd] = useState(String(range.end / 1000));
  useEffect(() => {
    setStart(String(range.start / 1000));
    setEnd(String(range.end / 1000));
  }, [group.id, range.start, range.end]);
  const beats = groupBeats(project, group);
  const first = beats[0];
  const last = beats.at(-1);
  const text = first && last && first.start !== undefined && last.end !== undefined
    ? project.script.slice(first.start, last.end)
    : beats.map((beat) => beat.text).join("");
  return <section className="border-t border-border bg-card px-3 py-2 text-xs" aria-label="段落与口播">
    <div className="flex flex-wrap items-center gap-2">
      <strong>当前段落 · {beats.reduce((count, beat) => count + beat.elements.length, 0)} 个画面元素</strong>
      <Button size="sm" variant="outline" onClick={onPreview}>{playing ? "暂停本段" : "播放本段"}</Button>
      <span className="text-muted-foreground">{group.audioRange?.source === "manual" ? "已手动设置口播区间" : group.audioRange ? "口播区间为估算值" : "按文字估算"}</span>
    </div>
    <p className="my-2 max-h-14 overflow-auto whitespace-pre-wrap leading-relaxed">{text}</p>
    <div className="flex flex-wrap items-center gap-2">
      <label>开始 <input aria-label="段落开始秒数" type="number" min="0" step="0.1" value={start} onChange={(event) => setStart(event.target.value)} className="w-20 rounded border px-1 py-1" /> 秒</label>
      <Button size="sm" variant="ghost" onClick={() => setStart(String(Number((playhead / 1000).toFixed(2))))}>用当前时间</Button>
      <label>结束 <input aria-label="段落结束秒数" type="number" min="0" step="0.1" value={end} onChange={(event) => setEnd(event.target.value)} className="w-20 rounded border px-1 py-1" /> 秒</label>
      <Button size="sm" variant="ghost" onClick={() => setEnd(String(Number((playhead / 1000).toFixed(2))))}>用当前时间</Button>
      <Button size="sm" onClick={() => onRange(Number(start) * 1000, Number(end) * 1000)}>应用区间</Button>
    </div>
    {project.narration ? <AudioWaveform src={project.narration.src} durationMs={project.narration.durationMs}
      startMs={range.start} endMs={range.end} playhead={playhead} onSeek={onSeek} /> : null}
    <p className="mt-1 text-muted-foreground">初始区间按原节奏估算，可试听口播后调整。</p>
  </section>;
}
