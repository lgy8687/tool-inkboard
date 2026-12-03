import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { parseLineSvg } from "../assets/online.ts";
import { getAsset, type LibraryAsset } from "../assets/library.ts";
import { runPipeline } from "../core/orchestrator.ts";
import { PAPER_PRESETS, paperChoiceId } from "../core/palette.ts";
import { setUniformDrawDuration, arrangeManualBoard, editBoardElement, addLibraryStroke, addBoardText, createManualBoard, updateManualTimeline, addStroke, deleteElement, duplicateElement, fileBase, insertImage, isProject, moveElement, pasteElement, relayoutBeatGroup, resizeElement, setPaper } from "../core/project.ts";
import { SAMPLE_SCRIPT } from "../core/sample.ts";
import { beatAt, formatTime } from "../core/timing.ts";
import type { LlmSettings, Project, VectorElement } from "../core/types.ts";
import { AssetLibrary } from "./AssetLibrary.tsx";
import { estimateParagraphRanges, paragraphRange, setParagraphElementTiming, setParagraphRange } from "../core/paragraph.ts";
import { ParagraphElement } from "./ParagraphElement.tsx";
import { ParagraphPanel } from "./ParagraphPanel.tsx";
import { BeatList } from "./BeatList.tsx";
import { ElementPanel } from "./ElementPanel.tsx";
import { ExportDialog, ImageDialog, ModelDialog, ScriptDialog } from "./dialogs.tsx";
import { Stage } from "./Stage.tsx";
import { downloadBlob, loadLlmSettings } from "./settings.ts";

const driverDemo = new URLSearchParams(location.search).get("demo") === "driver";
const PROJECT_KEY = driverDemo ? "tool-inkboard-driver-demo-v1" : "tool-inkboard-workspace-v2";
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
  const [saved] = useState(() => {
    const existing = readSavedProject();
    if (existing?.manualBoard && existing.defaultDrawDurationMs === undefined) return setUniformDrawDuration(existing, 2000);
    return existing ?? (driverDemo ? null : createManualBoard());
  });
  const [project, setProjectState] = useState<Project | null>(saved);
  const [selectedBeatId, setSelectedBeatId] = useState<string | null>(saved?.beats[0]?.id ?? null);
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState<PlayMode>(null);
  const [playToken, setPlayToken] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scriptOpen, setScriptOpen] = useState(false);
  const [textOpen, setTextOpen] = useState(false);
  const [textDraft, setTextDraft] = useState("");
  const [modelOpen, setModelOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [llm, setLlm] = useState<LlmSettings>(() => loadLlmSettings());
  const fileRef = useRef<HTMLInputElement>(null);
  const audioFileRef = useRef<HTMLInputElement>(null);
  const svgFileRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const playback = useRef({ origin: 0, end: 0, wall: 0 });
  const projectRef = useRef<Project | null>(project);
  const undoRef = useRef<Project[]>([]);
  const movingElementRef = useRef<string | null>(null);
  const timelineDragRef = useRef<string | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement>(null);
  const timelineFrameRef = useRef(0);
  const timelineSpeedRef = useRef(0);

  function stopTimelineScroll() {
    timelineSpeedRef.current = 0;
    cancelAnimationFrame(timelineFrameRef.current);
    timelineFrameRef.current = 0;
  }

  function autoScrollTimeline(clientX: number) {
    const scroller = timelineScrollRef.current;
    if (!scroller) return;
    const bounds = scroller.getBoundingClientRect();
    const edge = Math.min(90, bounds.width / 3);
    const left = Math.max(0, edge - (clientX - bounds.left));
    const right = Math.max(0, edge - (bounds.right - clientX));
    timelineSpeedRef.current = Math.max(-18, Math.min(18, (right - left) / edge * 18));
    if (!timelineSpeedRef.current || timelineFrameRef.current) return;
    const tick = () => {
      if (!timelineSpeedRef.current || !timelineScrollRef.current || !timelineDragRef.current) {
        timelineFrameRef.current = 0;
        return;
      }
      timelineScrollRef.current.scrollLeft += timelineSpeedRef.current;
      timelineFrameRef.current = requestAnimationFrame(tick);
    };
    timelineFrameRef.current = requestAnimationFrame(tick);
  }

  useEffect(() => () => cancelAnimationFrame(timelineFrameRef.current), []);
  const redoRef = useRef<Project[]>([]);
  const [historyCount, setHistoryCount] = useState({ undo: 0, redo: 0 });
  const setProject = useCallback((update: Project | null | ((current: Project | null) => Project | null), record = true) => {
    const previous = projectRef.current;
    const next = typeof update === "function" ? update(previous) : update;
    if (next === previous) return;
    if (previous && record) {
      undoRef.current.push(previous);
      if (undoRef.current.length > 80) undoRef.current.shift();
    }
    redoRef.current = [];
    projectRef.current = next;
    setProjectState(next);
    setHistoryCount({ undo: undoRef.current.length, redo: redoRef.current.length });
  }, []);
  const travelHistory = useCallback((direction: "undo" | "redo") => {
    const from = direction === "undo" ? undoRef.current : redoRef.current;
    const to = direction === "undo" ? redoRef.current : undoRef.current;
    const next = from.pop();
    if (!next) return;
    if (projectRef.current) to.push(projectRef.current);
    projectRef.current = next;
    setProjectState(next);
    setPlaying(null);
    setSelectedElementId(null);
    setHistoryCount({ undo: undoRef.current.length, redo: redoRef.current.length });
  }, []);
  const clipboardRef = useRef<{ beatId: string; element: VectorElement } | null>(null);
  const dialogsOpen = scriptOpen || textOpen || modelOpen || exportOpen || imageOpen;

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
    const initial = driverDemo
      ? fetch(import.meta.env.BASE_URL + "demos/driver.json").then(async (response) => {
          if (!response.ok) throw new Error("无法载入手绘样片");
          const data: unknown = await response.json();
          if (!isProject(data)) throw new Error("样片格式无效");
          return data;
        })
      : Promise.resolve(createManualBoard());
    void initial
      .then((next) => {
        if (cancel) return;
        setProject(next);
        setSelectedBeatId(next.beats[0]?.id ?? null);
        if (driverDemo && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) begin(0, next.durationMs, "full");
      })
      .catch((reason: unknown) => {
        if (!cancel) setError(reason instanceof Error ? reason.message : "示例排版失败");
      });
    return () => {
      cancel = true;
    };
  }, [begin, project, setProject]);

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
  }, [setProject]);

  const copyElement = useCallback((beatId: string, elementId: string) => {
    const source = projectRef.current?.beats.find((item) => item.id === beatId)?.elements.find((item) => item.id === elementId);
    if (source) clipboardRef.current = { beatId, element: structuredClone(source) };
    const newId = `el_${Math.random().toString(36).slice(2, 10)}`;
    const current = projectRef.current;
    if (!current) return;
    const next = duplicateElement(current, beatId, elementId, newId);
    if (next === current) return;
    setPlaying(null);
    setProject(next);
    setSelectedBeatId(beatId);
    setSelectedElementId(newId);
    setPlayhead((current) => (source && current + 1 < source.drawStartMs ? source.drawEndMs : current));
  }, [setProject]);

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
  }, [setProject]);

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
      if (command && !event.altKey && (key === "z" || key === "y")) {
        event.preventDefault();
        travelHistory(key === "y" || event.shiftKey ? "redo" : "undo");
        return;
      }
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
  }, [copyElement, dialogsOpen, pasteClipboard, playFull, playing, project, removeElement, selectedBeatId, selectedElementId, travelHistory]);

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
  const selectedGroup = project?.cameraGroups.find((group) => group.id === selectedBeat?.cameraGroupId) ?? null;

  function placeAsset(assetId: string) {
    if (!selectedBeatId) return;
    const asset = getAsset(assetId);
    if (!asset || asset.paths.length === 0) return;
    setPlaying(null);
    const elementId = `el_${Math.random().toString(36).slice(2, 10)}`;
    setProject((current) => {
      if (!current) return current;
      const next = addStroke(current, selectedBeatId, assetId, elementId);
      if (next.manualBoard) setPlayhead(next.durationMs);
      return next;
    });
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
        <Button variant="ghost" size="sm" disabled={!historyCount.undo} onClick={() => travelHistory("undo")}>撤销</Button>
        <Button variant="ghost" size="sm" disabled={!historyCount.redo} onClick={() => travelHistory("redo")}>重做</Button>
        <Button variant="outline" size="sm" onClick={() => {
          const next = createManualBoard();
          setPlaying(null);
          setProject(next);
          setSelectedBeatId(next.beats[0]?.id ?? null);
          setSelectedElementId(null);
          setPlayhead(next.durationMs);
        }}>新建白板</Button>
        {project?.manualBoard ? <Button variant="outline" size="sm" onClick={() => { setTextDraft(""); setTextOpen(true); }}>添加文字</Button> : null}
        {project?.manualBoard ? <>
          <Button variant="outline" size="sm" onClick={() => svgFileRef.current?.click()}>导入线稿 SVG</Button>
          <input ref={svgFileRef} type="file" accept=".svg,image/svg+xml" className="hidden" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            void file.text().then((source) => {
              try {
                const asset = parseLineSvg(source, `user:${crypto.randomUUID()}`, file.name);
                setProject((current) => {
                  if (!current) return current;
                  const next = addLibraryStroke(current, current.beats[0]!.id, asset);
                  setPlayhead(next.durationMs);
                  return next;
                });
              } catch (reason) {
                setError(reason instanceof Error ? reason.message : "无法导入 SVG");
              }
            });
          }} />
        </> : null}
        {project ? <>
          <Button variant="outline" size="sm" onClick={() => audioFileRef.current?.click()}>导入口播</Button>
          <input ref={audioFileRef} type="file" accept="audio/*" className="hidden" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result !== "string") return;
              const src = reader.result;
              const audio = new Audio(src);
              audio.onloadedmetadata = () => {
                try {
                  setProject((current) => {
                    if (!current) return current;
                    const next = structuredClone(current);
                    next.narration = { src, durationMs: Math.ceil(audio.duration * 1000) };
                    if (!next.manualBoard) return estimateParagraphRanges(next);
                    next.durationMs = Math.max(next.durationMs, next.narration.durationMs);
                    return next;
                  });
                  setError(null);
                } catch (reason) {
                  setError(reason instanceof Error ? reason.message : "口播导入失败。");
                }
              };
              audio.onerror = () => setError("无法读取音频文件。");
            };
            reader.readAsDataURL(file);
          }} />
          {project.narration ? <Button variant="ghost" size="sm" onClick={() => setProject((current) => {
            if (!current) return current;
            const next = structuredClone(current);
            delete next.narration;
            if (next.manualBoard) arrangeManualBoard(next);
            else next.durationMs = Math.max(...next.beats.map((beat) => beat.drawEndMs + beat.pauseMs), 0) + 640;
            return next;
          })}>移除口播</Button> : null}
        </> : null}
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
        {project?.manualBoard ? (
          <aside className="border-r border-border bg-card p-3">
            <h2 className="mb-3 text-sm font-medium">白板</h2>
            <Button size="sm" variant={libraryOpen ? "default" : "outline"} onClick={() => setLibraryOpen((open) => !open)}>素材库</Button>
            <p className="mt-3 text-xs text-muted-foreground">{project.beats[0]?.elements.length ?? 0} 个元素</p>
          </aside>
        ) : project ? (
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
              onSelectElement={(elementId, beatId) => {
                if (beatId) setSelectedBeatId(beatId);
                setSelectedElementId(elementId);
              }}
              onDelete={() => {
                if (!selectedBeatId || !selectedElementId) return;
                removeElement(selectedBeatId, selectedElementId);
              }}
              onDuplicate={() => {
                if (!selectedBeatId || !selectedElementId) return;
                copyElement(selectedBeatId, selectedElementId);
              }}
              onMove={(beatId, elementId, x, y, refit) => {
                const firstMove = movingElementRef.current !== elementId;
                if (!refit) movingElementRef.current = elementId;
                setProject((current) => (current ? moveElement(current, beatId, elementId, x, y, current.manualBoard ? false : refit) : current), firstMove);
                if (refit) movingElementRef.current = null;
              }}
              onSetCamera={project.manualBoard ? (camera) => {
                setProject((current) => {
                  if (!current) return current;
                  const next = structuredClone(current);
                  const element = next.beats[0]?.elements.find((item) => item.id === selectedElementId);
                  const group = next.cameraGroups[0];
                  if (element) { element.camera = camera; arrangeManualBoard(next); }
                  else if (group) { group.camera = camera; group.introCamera = undefined; group.widenAtMs = undefined; }
                  return next;
                });
              } : undefined}
              onDropAsset={(assetId) => placeAsset(assetId)}
            />
          ) : (
            <div className="grid min-h-[420px] flex-1 place-items-center text-sm text-muted-foreground">正在把示例文案排成镜头…</div>
          )}
          {project ? (
            <AssetLibrary
              open={libraryOpen}
              beatLabel={project.manualBoard ? "白板" : selectedBeat?.text ?? ""}
              canAdd={Boolean(selectedBeat)}
              onClose={() => setLibraryOpen(false)}
              onAdd={(assetId) => placeAsset(assetId)}
              onAddOnline={(asset: LibraryAsset) => {
                if (!project || !selectedBeatId) return;
                const id = crypto.randomUUID();
                const next = addLibraryStroke(project, selectedBeatId, asset, id);
                setProject(next);
                setSelectedElementId(id);
                setPlayhead(next.manualBoard ? next.durationMs : Math.max(playhead, next.beats.find((beat) => beat.id === selectedBeatId)?.drawEndMs ?? 0));
              }}
              onInsertImage={() => setImageOpen(true)}
            />
          ) : null}
          </div>
          {project && !project.manualBoard && selectedGroup ? <div className="shrink-0 border-t border-border bg-card px-3 py-2" aria-label="本段画面">
            <div className="mb-1 text-xs font-medium">本段画面 · 按出现时间排列</div>
            <div className="flex gap-2 overflow-x-auto">
              {project.beats.filter((beat) => beat.cameraGroupId === selectedGroup.id)
                .flatMap((beat) => beat.elements.map((element) => ({ beat, element })))
                .sort((a, b) => a.element.drawStartMs - b.element.drawStartMs)
                .map(({ beat, element }) => <ParagraphElement key={element.id} element={element} selected={selectedElementId === element.id}
                  onSelect={() => { setPlaying(null); setSelectedBeatId(beat.id); setSelectedElementId(element.id); setPlayhead(Math.max(beat.drawEndMs, element.drawEndMs)); }}
                  onTiming={(start, duration) => {
                    try {
                      setProject(setParagraphElementTiming(project, selectedGroup.id, element.id, start, duration));
                      setError(null);
                    } catch (reason) {
                      setError(reason instanceof Error ? reason.message : "无法调整时间");
                    }
                  }}
                />)}
              {!project.beats.some((beat) => beat.cameraGroupId === selectedGroup.id && beat.elements.length) ? <span className="text-xs text-muted-foreground">本段暂无画面，可从素材库添加。</span> : null}
            </div>
          </div> : null}
          {project && !project.manualBoard && selectedGroup ? <ParagraphPanel
            project={project}
            group={selectedGroup}
            playhead={playhead}
            playing={playing === "beat"}
            onSeek={(time) => { setPlaying(null); setPlayhead(time); }}
            onRange={(start, end) => {
              try {
                const next = setParagraphRange(project, selectedGroup.id, start, end);
                setPlaying(null);
                setProject(next);
                setPlayhead(start);
                setError(null);
              } catch (reason) {
                setError(reason instanceof Error ? reason.message : "区间设置失败。");
              }
            }}
            onPreview={() => {
              if (playing === "beat") { setPlaying(null); return; }
              const range = paragraphRange(project, selectedGroup);
              begin(range.start, range.end, "beat");
            }}
          /> : null}
          {project?.manualBoard ? (
            <div className="shrink-0 border-t border-border bg-card px-3 py-2" aria-label="元素时间线">
              <div className="mb-1 flex items-center justify-between text-xs font-medium">
                <span className="flex items-center gap-2">
                  绘制顺序
                  <label className="font-normal">统一绘制
                    <input aria-label="统一绘制时长" className="mx-1 w-14 rounded border px-1 py-0.5" type="number" min="0.2" max="60" step="0.1" value={(project.defaultDrawDurationMs ?? 2000) / 1000} onChange={(event) => {
                      const seconds = Number(event.target.value);
                      if (seconds >= 0.2 && seconds <= 60) setProject(setUniformDrawDuration(project, seconds * 1000));
                    }} />秒
                  </label>
                </span>
                <span className="flex items-center gap-1">
                  <button type="button" aria-label="时间线向左滚动" className="rounded border px-2 py-1" onClick={() => timelineScrollRef.current?.scrollBy({ left: -400, behavior: "smooth" })}>‹</button>
                  <button type="button" aria-label="时间线向右滚动" className="rounded border px-2 py-1" onClick={() => timelineScrollRef.current?.scrollBy({ left: 400, behavior: "smooth" })}>›</button>
                </span>
              </div>
              <div ref={timelineScrollRef} className="flex min-w-0 gap-2 overflow-x-auto pb-1"
                onDragOver={(event) => { event.preventDefault(); if (timelineDragRef.current) autoScrollTimeline(event.clientX); }}
                onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) stopTimelineScroll(); }}
                onDrop={stopTimelineScroll}>
                {project.beats[0]?.elements.map((element, index, elements) => (
                  <div key={element.id} draggable
                    onDragStart={(event) => {
                      timelineDragRef.current = element.id;
                      event.dataTransfer.effectAllowed = "move";
                      event.dataTransfer.setData("text/plain", element.id);
                    }}
                    onDragEnd={() => { timelineDragRef.current = null; stopTimelineScroll(); }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      const source = timelineDragRef.current;
                      if (!source || source === element.id) return;
                      const origin = elements.findIndex((item) => item.id === source);
                      if (origin >= 0) setProject(updateManualTimeline(project, source, { move: index - origin }));
                      timelineDragRef.current = null;
                    }}
                    className="flex w-48 shrink-0 cursor-grab flex-col gap-1 rounded border border-border p-2 text-xs">
                    <button className="truncate text-left font-medium" onClick={() => {
                      setPlaying(null);
                      setSelectedBeatId(project.beats[0]!.id);
                      setSelectedElementId(element.id);
                      setPlayhead(project.durationMs);
                    }}>{index + 1}. {element.name}</button>
                    {element.camera ? <span className="text-muted-foreground">已设置镜头 <button className="underline" onClick={() => setProject((current) => {
                      if (!current) return current;
                      const next = structuredClone(current);
                      const item = next.beats[0]?.elements.find((entry) => entry.id === element.id);
                      if (item) { delete item.camera; arrangeManualBoard(next); }
                      return next;
                    })}>移除</button></span> : null}
                    <div className="flex items-center gap-1">
                      <button aria-label={`前移 ${element.name}`} disabled={index === 0} onClick={() => setProject(updateManualTimeline(project, element.id, { move: -1 }))}>◀</button>
                      <button aria-label={`后移 ${element.name}`} disabled={index === elements.length - 1} onClick={() => setProject(updateManualTimeline(project, element.id, { move: 1 }))}>▶</button>
                      <label className="ml-1">绘制 <input className="w-12 rounded border px-1" type="number" min="0.2" max="60" step="0.1" value={Number(((element.drawEndMs - element.drawStartMs) / 1000).toFixed(1))} onChange={(event) => {
                        const duration = Number(event.target.value);
                        if (duration > 0) setProject(updateManualTimeline(project, element.id, { duration: duration * 1000 }));
                      }} /> 秒</label>
                    </div>
                    <label>停留 <input aria-label={`${element.name}停留时间`} className="w-12 rounded border px-1" type="number" min="0" max="60" step="0.1" value={(element.pauseAfterMs ?? 300) / 1000} onChange={(event) => {
                      if (event.target.value !== "") setProject(updateManualTimeline(project, element.id, { pause: Number(event.target.value) * 1000 }));
                    }} /> 秒</label>
                    {element.camera ? <label>镜头移动 <input aria-label={`${element.name}镜头移动时间`} className="w-12 rounded border px-1" type="number" min="0" max="60" step="0.1" value={(element.cameraTransitionMs ?? 300) / 1000} onChange={(event) => {
                      if (event.target.value !== "") setProject(updateManualTimeline(project, element.id, { transition: Number(event.target.value) * 1000 }));
                    }} /> 秒</label> : null}
                  </div>
                ))}
                {!project.beats[0]?.elements.length ? <span className="text-xs text-muted-foreground">从素材库或上方添加文字</span> : null}
              </div>
            </div>
          ) : null}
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
            {project?.manualBoard ? <label className="text-xs">绘制工具
              <select aria-label="绘制工具" className="ml-1 rounded border bg-background p-1" value={project.drawingTool ?? "pen"} onChange={(event) => {
                const tool = event.target.value as "hand" | "pen" | "fountain" | "none";
                setProject((current) => current ? { ...current, drawingTool: tool } : current);
              }}><option value="pen">签字笔</option><option value="fountain">钢笔</option><option value="hand">握笔手</option><option value="none">无手无笔</option></select>
            </label> : null}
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
            onEdit={(elementId, updates) => {
              if (!selectedBeatId) return;
              setProject((current) => current ? editBoardElement(current, selectedBeatId, elementId, updates) : current);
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

      <Dialog open={textOpen} onOpenChange={setTextOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>添加文字</DialogTitle>
            <DialogDescription>输入要出现在白板上的文字。添加后可在画布移动，并在右侧修改大小、颜色和角度。</DialogDescription>
          </DialogHeader>
          <textarea autoFocus aria-label="输入文字" className="min-h-28 w-full rounded-md border border-input bg-background p-3 text-sm" value={textDraft} onChange={(event) => setTextDraft(event.target.value)} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setTextOpen(false)}>取消</Button>
            <Button disabled={!textDraft.trim()} onClick={() => {
              if (!project || !textDraft.trim()) return;
              const next = addBoardText(project, textDraft);
              setProject(next);
              setSelectedBeatId(next.beats[0]?.id ?? null);
              setSelectedElementId(next.beats[0]?.elements.at(-1)?.id ?? null);
              setPlayhead(next.durationMs);
              setTextOpen(false);
            }}>添加到画布</Button>
          </div>
        </DialogContent>
      </Dialog>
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
        manual={project?.manualBoard}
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
          if (next.manualBoard) setPlayhead(next.durationMs);
          if (placed) setSelectedElementId(placed.id);
          setError(null);
        }}
      />
    </div>
  );
}
