import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { getAsset } from "../assets/library.ts";
import { runPipeline } from "../core/orchestrator.ts";
import { PAPER_PRESETS, paperChoiceId } from "../core/palette.ts";
import { addStroke, deleteElement, duplicateElement, fileBase, insertImage, isProject, moveElement, pasteElement, relayoutBeatGroup, resizeElement, setPaper } from "../core/project.ts";
import { SAMPLE_SCRIPT, SAMPLE_TITLE } from "../core/sample.ts";
import { beatAt, formatTime } from "../core/timing.ts";
import type { LlmSettings, Project, VectorElement } from "../core/types.ts";
import { AssetLibrary } from "./AssetLibrary.tsx";
import { BeatList } from "./BeatList.tsx";
import { ElementPanel } from "./ElementPanel.tsx";
import { ExportDialog, ImageDialog, ModelDialog, ScriptDialog } from "./dialogs.tsx";
import { Stage } from "./Stage.tsx";
import { downloadBlob, loadLlmSettings } from "./settings.ts";

const PROJECT_KEY = "tool-inkboard-project-v1";
type PlayMode = "full" | "beat" | null;

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function readSavedProject(): Project | null {
  try {
    const saved = sessionStorage.getItem(PROJECT_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved) as unknown;
    return isProject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function Editor() {
  const [saved] = useState(readSavedProject);
  const [project, setProject] = useState<Project | null>(saved);
  const [selectedBeatId, setSelectedBeatId] = useState<string | null>(saved?.beats[0]?.id ?? null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState<PlayMode>(null);
  const [playToken, setPlayToken] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scriptOpen, setScriptOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [llm, setLlm] = useState<LlmSettings>(() => loadLlmSettings());
  const fileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const playback = useRef({ origin: 0, end: 0, wall: 0 });
  const projectRef = useRef<Project | null>(project);
  const clipboardRef = useRef<{ beatId: string; element: VectorElement } | null>(null);
  const dialogsOpen = scriptOpen || modelOpen || exportOpen || imageOpen;

  useEffect(() => {
    if (!project) return;
    const handle = window.setTimeout(() => {
      try {
        sessionStorage.setItem(PROJECT_KEY, JSON.stringify(project));
      } catch {
        // 嵌了引用图的项目可能超过会话存储，播放不依赖这份缓存。
      }
    }, 250);
    return () => window.clearTimeout(handle);
  }, [project]);

  const begin = useCallback((origin: number, end: number, mode: Exclude<PlayMode, null>) => {
    playback.current = { origin, end, wall: performance.now() };
    setPlayhead(origin);
    setPlaying(mode);
    setPlayToken((value) => value + 1);
  }, []);

  useEffect(() => {
    if (project) return;
    let cancel = false;
    void runPipeline(SAMPLE_SCRIPT, { llm: null, title: SAMPLE_TITLE })
      .then((next) => {
        if (cancel) return;
        projectRef.current = next;
        setProject(next);
        setSelectedBeatId(next.beats[0]?.id ?? null);
        if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) begin(0, next.durationMs, "full");
      })
      .catch((reason: unknown) => {
        if (!cancel) setError(reason instanceof Error ? reason.message : "示例排版失败");
      });
    return () => {
      cancel = true;
    };
  }, [begin, project]);

  useEffect(() => {
    projectRef.current = project;
  });

  useEffect(() => {
    if (!playing) return;
    const spec = playback.current;
    const mode = playing;
    let frame = 0;
    let shownBeatId = "";
    const tick = (now: number) => {
      const time = spec.origin + (now - spec.wall);
      const current = projectRef.current;
      if (mode === "full" && current) {
        const beat = beatAt(current, Math.min(time, spec.end));
        if (beat && beat.id !== shownBeatId) {
          shownBeatId = beat.id;
          setSelectedBeatId(beat.id);
          setSelectedElementId(null);
        }
      }
      if (time >= spec.end) {
        setPlayhead(spec.end);
        setPlaying(null);
        return;
      }
      setPlayhead(time);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [playing, playToken]);

  useEffect(() => {
    const audio = audioRef.current;
    const src = project?.narration?.src;
    if (!audio || !src) return;
    if (audio.getAttribute("src") !== src) audio.setAttribute("src", src);
    if (playing) {
      audio.currentTime = playback.current.origin / 1000;
      void audio.play().catch(() => undefined);
      return;
    }
    audio.pause();
  }, [playing, playToken, project?.narration?.src]);

  useEffect(() => {
    if (playing) return;
    const audio = audioRef.current;
    if (!audio || !project?.narration?.src) return;
    const target = playhead / 1000;
    if (Math.abs(audio.currentTime - target) > 0.08) audio.currentTime = target;
  }, [playhead, playing, project?.narration?.src]);

  const playFull = useCallback(() => {
    if (!project) return;
    const origin = playhead >= project.durationMs - 40 ? 0 : playhead;
    begin(origin, project.durationMs, "full");
  }, [begin, playhead, project]);

  const playBeat = useCallback(() => {
    if (!project || !selectedBeatId) return;
    const beat = project.beats.find((item) => item.id === selectedBeatId);
    if (!beat) return;
    begin(beat.cameraStartMs, beat.drawEndMs + beat.pauseMs, "beat");
  }, [begin, project, selectedBeatId]);

  const removeElement = useCallback((beatId: string, elementId: string) => {
    setPlaying(null);
    setProject((current) => (current ? deleteElement(current, beatId, elementId) : current));
    setSelectedElementId((current) => (current === elementId ? null : current));
  }, []);

  const copyElement = useCallback((beatId: string, elementId: string) => {
    const source = projectRef.current?.beats.find((item) => item.id === beatId)?.elements.find((item) => item.id === elementId);
    if (source) clipboardRef.current = { beatId, element: structuredClone(source) };
    const newId = `el_${Math.random().toString(36).slice(2, 10)}`;
    let pasted = false;
    setPlaying(null);
    setProject((current) => {
      if (!current) return current;
      const next = duplicateElement(current, beatId, elementId, newId);
      pasted = next !== current;
      return next;
    });
    if (!pasted) return;
    setSelectedBeatId(beatId);
    setSelectedElementId(newId);
    setPlayhead((current) => (source && current + 1 < source.drawStartMs ? source.drawEndMs : current));
  }, []);

  const pasteClipboard = useCallback(() => {
    const clip = clipboardRef.current;
    const currentProject = projectRef.current;
    if (!clip || !currentProject) return;
    const newId = `el_${Math.random().toString(36).slice(2, 10)}`;
    const next = pasteElement(currentProject, clip.beatId, clip.element, newId);
    if (next === currentProject) return;
    setPlaying(null);
    setProject(next);
    setSelectedBeatId(clip.beatId);
    setSelectedElementId(newId);
    const beat = next.beats.find((item) => item.id === clip.beatId);
    if (beat) setPlayhead((current) => Math.max(current, beat.drawEndMs));
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (dialogsOpen || isTypingTarget(event.target)) return;
      if (event.code === "Space") {
        event.preventDefault();
        if (playing) setPlaying(null);
        else playFull();
        return;
      }
      if (event.repeat) return;
      const command = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (command && !event.altKey && key === "c") {
        if ((window.getSelection()?.toString() ?? "").length > 0) return;
        if (!project || !selectedBeatId || !selectedElementId) return;
        const element = project.beats.find((item) => item.id === selectedBeatId)?.elements.find((item) => item.id === selectedElementId);
        if (!element) return;
        clipboardRef.current = { beatId: selectedBeatId, element: structuredClone(element) };
        event.preventDefault();
        return;
      }
      if (command && !event.altKey && key === "v") {
        if (!clipboardRef.current) return;
        event.preventDefault();
        pasteClipboard();
        return;
      }
      if (command && !event.altKey && key === "d") {
        if (!selectedBeatId || !selectedElementId) return;
        event.preventDefault();
        copyElement(selectedBeatId, selectedElementId);
        return;
      }
      if ((event.key === "Delete" || event.key === "Backspace") && !command && !event.altKey) {
        if (!selectedBeatId || !selectedElementId) return;
        event.preventDefault();
        removeElement(selectedBeatId, selectedElementId);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [copyElement, dialogsOpen, pasteClipboard, playFull, playing, project, removeElement, selectedBeatId, selectedElementId]);

  const selectBeat = useCallback(
    (beatId: string) => {
      setPlaying(null);
      setSelectedBeatId(beatId);
      setSelectedElementId(null);
      const beat = project?.beats.find((item) => item.id === beatId);
      if (beat) setPlayhead(beat.drawEndMs);
    },
    [project],
  );

  async function generate(script: string, useModel: boolean) {
    setBusy(true);
    setError(null);
    setPlaying(null);
    try {
      const generated = await runPipeline(script, { llm: useModel ? llm : null });
      const next = project?.paperId ? setPaper(generated, project.paperId) : generated;
      setProject(next);
      setSelectedBeatId(next.beats[0]?.id ?? null);
      setSelectedElementId(null);
      setPlayhead(0);
      setScriptOpen(false);
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        begin(0, next.durationMs, "full");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "排版失败");
    } finally {
      setBusy(false);
    }
  }

  const selectedBeat = project?.beats.find((beat) => beat.id === selectedBeatId) ?? null;

  function placeAsset(assetId: string) {
    if (!selectedBeatId) return;
    const asset = getAsset(assetId);
    if (!asset || asset.paths.length === 0) return;
    setPlaying(null);
    const elementId = `el_${Math.random().toString(36).slice(2, 10)}`;
    setProject((current) => (current ? addStroke(current, selectedBeatId, assetId, elementId) : current));
    setSelectedElementId(elementId);
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background text-foreground max-lg:h-auto max-lg:min-h-dvh max-lg:overflow-visible">
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2">
        <div className="mr-2 min-w-0">
          <div className="font-brush text-2xl leading-none">墨板</div>
          <div className="text-[11px] tracking-wide text-muted-foreground">tool-inkboard</div>
        </div>
        <div className="hidden min-w-0 flex-1 truncate text-sm sm:block">{project?.title ?? "正在准备示例"}</div>
        <Button variant="outline" size="sm" onClick={() => setScriptOpen(true)}>
          导入文案
        </Button>
        <Button variant="outline" size="sm" onClick={() => setModelOpen(true)}>
          模型
        </Button>
        <Button variant="outline" size="sm" disabled={!project} onClick={() => project && downloadBlob(new Blob([JSON.stringify(project, null, 2)], { type: "application/json" }), `${fileBase(project.title)}.json`)}>
          项目 JSON
        </Button>
        <Button variant="ghost" size="sm" onClick={() => fileRef.current?.click()}>
          打开 JSON
        </Button>
        <Button size="sm" disabled={!project} onClick={() => setExportOpen(true)}>
          导出 MP4
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            void file.text().then((text) => {
              try {
                const parsed = JSON.parse(text) as unknown;
                if (!isProject(parsed)) throw new Error("这不是墨板项目文件。");
                setPlaying(null);
                setProject(parsed);
                setSelectedBeatId(parsed.beats[0]?.id ?? null);
                setSelectedElementId(null);
                setPlayhead(0);
                setError(null);
              } catch (reason) {
                setError(reason instanceof Error ? reason.message : "无法打开项目");
              }
            });
          }}
        />
      </header>

      {error ? <p className="bg-primary/10 px-3 py-2 text-sm text-primary">{error}</p> : null}
      {project?.warnings.length ? (
        <p className="border-b border-border px-3 py-1.5 text-xs text-muted-foreground">{project.warnings.join(" ")}</p>
      ) : null}

      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[272px_minmax(0,1fr)_300px]">
        {project ? (
          <BeatList
            project={project}
            selectedBeatId={selectedBeatId}
            libraryOpen={libraryOpen}
            onToggleLibrary={() => setLibraryOpen((open) => !open)}
            onSelect={selectBeat}
          />
        ) : (
          <div className="bg-card" />
        )}
        <section className="flex min-h-0 min-w-0 flex-col">
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {project ? (
            <Stage
              project={project}
              playhead={playhead}
              playing={playing !== null}
              selectedBeatId={selectedBeatId}
              selectedElementId={selectedElementId}
              onSelectElement={setSelectedElementId}
              onDelete={() => {
                if (!selectedBeatId || !selectedElementId) return;
                removeElement(selectedBeatId, selectedElementId);
              }}
              onDuplicate={() => {
                if (!selectedBeatId || !selectedElementId) return;
                copyElement(selectedBeatId, selectedElementId);
              }}
              onMove={(elementId, x, y, refit) => {
                if (!selectedBeatId) return;
                setProject((current) => (current ? moveElement(current, selectedBeatId, elementId, x, y, refit) : current));
              }}
              onDropAsset={(assetId) => placeAsset(assetId)}
            />
          ) : (
            <div className="grid min-h-[420px] flex-1 place-items-center text-sm text-muted-foreground">正在把示例文案排成镜头…</div>
          )}
          {project ? (
            <AssetLibrary
              open={libraryOpen}
              beatLabel={selectedBeat?.text ?? ""}
              canAdd={Boolean(selectedBeat)}
              onClose={() => setLibraryOpen(false)}
              onAdd={(assetId) => placeAsset(assetId)}
              onInsertImage={() => setImageOpen(true)}
            />
          ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border bg-card px-3 py-2">
            <Button
              size="sm"
              variant={playing === "full" ? "default" : "secondary"}
              disabled={!project}
              onClick={() => (playing === "full" ? setPlaying(null) : playFull())}
            >
              {playing === "full" ? "暂停" : "播放整片"}
            </Button>
            <Button size="sm" variant="secondary" disabled={!selectedBeat} onClick={playBeat}>
              播放这句
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={!project}
              onClick={() => {
                setPlaying(null);
                setPlayhead(0);
              }}
            >
              回到开头
            </Button>
            <Separator orientation="vertical" className="mx-1 hidden h-6 sm:block" />
            <span className="text-xs tabular-nums text-muted-foreground">
              {formatTime(playhead)} / {formatTime(project?.durationMs ?? 0)}
            </span>
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span id="paper-label">纸</span>
              <Select
                value={project ? paperChoiceId(project) : "rough"}
                disabled={!project}
                onValueChange={(paperId) => {
                  setProject((current) => (current ? setPaper(current, paperId) : current));
                }}
              >
                <SelectTrigger className="h-8 w-[7.4rem] bg-background" aria-labelledby="paper-label">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAPER_PRESETS.map((preset) => (
                    <SelectItem key={preset.id} value={preset.id}>
                      <span className="flex items-center gap-2">
                        <span
                          className="size-3 shrink-0 rounded-[3px] border border-black/15"
                          style={{ backgroundColor: preset.color }}
                        />
                        {preset.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <input
              className="h-1.5 min-w-32 flex-1 accent-[#a33b32]"
              type="range"
              min={0}
              max={Math.max(1, project?.durationMs ?? 1)}
              step={20}
              value={Math.min(playhead, project?.durationMs ?? 0)}
              aria-label="时间"
              disabled={!project}
              onChange={(event) => {
                setPlaying(null);
                setPlayhead(Number(event.target.value));
              }}
            />
          </div>
        </section>
        {project ? (
          <ElementPanel
            project={project}
            beatId={selectedBeatId}
            selectedElementId={selectedElementId}
            onSelectElement={setSelectedElementId}
            onDelete={(elementId) => {
              if (!selectedBeatId) return;
              removeElement(selectedBeatId, elementId);
            }}
            onDuplicate={(elementId) => {
              if (!selectedBeatId) return;
              copyElement(selectedBeatId, elementId);
            }}
            onResize={(elementId, width) => {
              if (!selectedBeatId) return;
              setProject((current) => (current ? resizeElement(current, selectedBeatId, elementId, width) : current));
            }}
            onRelayout={() => {
              if (!selectedBeatId) return;
              setProject((current) => (current ? relayoutBeatGroup(current, selectedBeatId) : current));
            }}
            onInsertImage={() => setImageOpen(true)}
          />
        ) : (
          <div className="bg-card" />
        )}
      </div>

      <audio ref={audioRef} preload="auto" className="hidden" />
      <footer className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-3 py-1.5 text-[11px] text-muted-foreground">
        <span>{project ? (project.generatedBy === "llm" ? "模型分镜" : "本地分镜") : "准备中"}</span>
        <span>{llm.apiKey ? "模型密钥在本机" : "未配置密钥"}</span>
        <span>拖动纸面</span>
        <span>滚轮缩放</span>
        <span>空格播放</span>
        <span>Delete 删除</span>
        <span>Ctrl/⌘ C V 复制</span>
        <span className="truncate">{selectedBeat ? selectedBeat.text : "点左边一句，字幕就是原文"}</span>
      </footer>

      <ScriptDialog
        open={scriptOpen}
        onOpenChange={setScriptOpen}
        initialScript={project?.script || SAMPLE_SCRIPT}
        canUseModel={Boolean(llm.apiKey && llm.baseUrl && llm.model)}
        busy={busy}
        onGenerate={(script, useModel) => void generate(script, useModel)}
      />
      <ModelDialog open={modelOpen} onOpenChange={setModelOpen} settings={llm} onSave={setLlm} />
      <ExportDialog open={exportOpen} onOpenChange={setExportOpen} project={project} />
      <ImageDialog
        open={imageOpen}
        onOpenChange={setImageOpen}
        sentence={selectedBeat?.text ?? ""}
        onInsert={(image) => {
          if (!project || !selectedBeatId) return;
          const next = insertImage(project, selectedBeatId, image);
          if (next === project) {
            setError("这一句里没有这几个字，图片没有插入。");
            return;
          }
          const beat = next.beats.find((item) => item.id === selectedBeatId);
          const placed = [...(beat?.elements ?? [])].reverse().find((item) => item.kind === "image" && item.imageSrc === image.src);
          setProject(next);
          if (placed) setSelectedElementId(placed.id);
          setError(null);
        }}
      />
    </div>
  );
}
