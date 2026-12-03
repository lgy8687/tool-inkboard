import { useEffect, useState } from "react";
import type { VectorElement } from "../core/types.ts";
import { formatTime } from "../core/timing.ts";

export function ParagraphElement({ element, selected, onSelect, onTiming }: {
  element: VectorElement;
  selected: boolean;
  onSelect: () => void;
  onTiming: (start: number, duration: number) => void;
}) {
  const [start, setStart] = useState(String(element.drawStartMs / 1000));
  const [duration, setDuration] = useState(String((element.drawEndMs - element.drawStartMs) / 1000));
  useEffect(() => {
    setStart(String(element.drawStartMs / 1000));
    setDuration(String((element.drawEndMs - element.drawStartMs) / 1000));
  }, [element.id, element.drawStartMs, element.drawEndMs]);
  return <div className={`w-44 shrink-0 rounded border p-2 text-xs ${selected ? "border-primary bg-secondary" : "border-border"}`}>
    <button className="block w-full truncate text-left font-medium" onClick={onSelect}>{element.name}</button>
    <span className="block truncate text-muted-foreground">{formatTime(element.drawStartMs)} · {element.anchor?.phrase ?? "本段画面"}</span>
    <label className="mt-1 block">出现 <input aria-label={`${element.name}出现时间`} type="number" min="0" step="0.1" className="w-16 rounded border px-1" value={start} onChange={(event) => setStart(event.target.value)} /> 秒</label>
    <label className="mt-1 block">绘制 <input aria-label={`${element.name}绘制时长`} type="number" min="0.1" step="0.1" className="w-16 rounded border px-1" value={duration} onChange={(event) => setDuration(event.target.value)} /> 秒</label>
    <button className="mt-1 underline" onClick={() => onTiming(Number(start) * 1000, Number(duration) * 1000)}>应用时间</button>
  </div>;
}
