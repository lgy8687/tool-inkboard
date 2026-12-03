import { useEffect, useRef, useState } from "react";

export function AudioWaveform({ src, durationMs, startMs, endMs, playhead, onSeek }: {
  src: string;
  durationMs: number;
  startMs: number;
  endMs: number;
  playhead: number;
  onSeek: (ms: number) => void;
}) {
  const [peaks, setPeaks] = useState<number[]>([]);
  const [error, setError] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let active = true;
    let context: AudioContext | null = null;
    setPeaks([]);
    setError(false);
    void (async () => {
      try {
        const bytes = await fetch(src).then((response) => response.arrayBuffer());
        context = new AudioContext();
        const decoded = await context.decodeAudioData(bytes);
        if (!active) return;
        const channel = decoded.getChannelData(0);
        const count = 500;
        const step = Math.max(1, Math.floor(channel.length / count));
        const result = Array.from({ length: count }, (_, index) => {
          let peak = 0;
          for (let j = index * step; j < Math.min(channel.length, (index + 1) * step); j += 16) {
            peak = Math.max(peak, Math.abs(channel[j] ?? 0));
          }
          return peak;
        });
        setPeaks(result);
      } catch {
        if (active) setError(true);
      } finally {
        if (context) void context.close();
      }
    })();
    return () => { active = false; };
  }, [src]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const width = canvas.width;
    const height = canvas.height;
    const span = Math.max(1, durationMs);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#eee9df";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "rgba(163,59,50,.16)";
    ctx.fillRect(startMs / span * width, 0, (endMs - startMs) / span * width, height);
    ctx.strokeStyle = "#77685c";
    ctx.lineWidth = 1;
    ctx.beginPath();
    peaks.forEach((peak, index) => {
      const x = (index + 0.5) / peaks.length * width;
      const h = Math.max(1, peak * (height / 2 - 3));
      ctx.moveTo(x, height / 2 - h);
      ctx.lineTo(x, height / 2 + h);
    });
    ctx.stroke();
    ctx.strokeStyle = "#a33b32";
    ctx.lineWidth = 2;
    const x = Math.max(0, Math.min(width, playhead / span * width));
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
  }, [peaks, durationMs, startMs, endMs, playhead]);

  return <div className="mt-2">
    <div className="flex justify-between text-[11px] text-muted-foreground">
      <span>口播波形 · 红色区域是本段 · 点击定位</span>
      {error ? <span>波形读取失败，仍可使用时间输入</span> : null}
    </div>
    <canvas ref={canvasRef} width={1000} height={52} role="slider" tabIndex={0}
      aria-label="口播波形定位" aria-valuemin={0} aria-valuemax={Math.round(durationMs / 1000)}
      aria-valuenow={Math.round(playhead / 1000)}
      className="mt-1 h-12 w-full cursor-pointer rounded border border-border"
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        onSeek(Math.max(0, Math.min(durationMs, (event.clientX - rect.left) / rect.width * durationMs)));
      }}
      onKeyDown={(event) => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        event.preventDefault();
        onSeek(Math.max(0, Math.min(durationMs, playhead + (event.key === "ArrowRight" ? 1000 : -1000))));
      }}
    />
  </div>;
}
