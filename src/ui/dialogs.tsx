import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { fileBase } from "../core/project.ts";
import type { AnchorCue, LlmSettings, Project, RevealKind } from "../core/types.ts";
import { FFMPEG_AAC_HINT, exportProjectMp4 } from "../render/exportMp4.ts";
import { SAMPLE_SCRIPT } from "../core/sample.ts";
import { LLM_PRESETS, downloadBlob, saveLlmSettings } from "./settings.ts";

export function ScriptDialog({
  open,
  onOpenChange,
  initialScript,
  canUseModel,
  busy,
  onGenerate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialScript: string;
  canUseModel: boolean;
  busy: boolean;
  onGenerate: (script: string, useModel: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open ? (
          <ScriptForm key={initialScript} initialScript={initialScript} canUseModel={canUseModel} busy={busy} onGenerate={onGenerate} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ScriptForm({
  initialScript,
  canUseModel,
  busy,
  onGenerate,
}: {
  initialScript: string;
  canUseModel: boolean;
  busy: boolean;
  onGenerate: (script: string, useModel: boolean) => void;
}) {
  const [text, setText] = useState(initialScript);
  const [useModel, setUseModel] = useState(false);

  return (
    <>
        <DialogHeader>
          <DialogTitle>导入文案</DialogTitle>
          <DialogDescription>
            原文会原样保留。底部字幕按一口气的短句切，同一段停在同一个镜头里。不会改写台词，也不会在纸上自动写标题。
          </DialogDescription>
        </DialogHeader>
        <Textarea value={text} onChange={(event) => setText(event.target.value)} aria-label="文案" />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={useModel && canUseModel}
              disabled={!canUseModel}
              onChange={(event) => setUseModel(event.target.checked)}
            />
            用已配置的模型建议分镜
          </label>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setText(SAMPLE_SCRIPT)}>
              填入示例
            </Button>
            <Button disabled={busy || !text.trim()} onClick={() => onGenerate(text, useModel && canUseModel)}>
              {busy ? "正在排版…" : "生成墨板"}
            </Button>
          </div>
        </div>
        {!canUseModel ? <p className="mt-2 text-xs text-muted-foreground">还没有密钥，会用本地规则。可以先在「模型」里配置。</p> : null}
    </>
  );
}

export function ModelDialog({
  open,
  onOpenChange,
  settings,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: LlmSettings;
  onSave: (settings: LlmSettings) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open ? <ModelForm key={`${settings.baseUrl}|${settings.model}|${settings.disableThinking}`} settings={settings} onSave={onSave} onOpenChange={onOpenChange} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function ModelForm({
  settings,
  onSave,
  onOpenChange,
}: {
  settings: LlmSettings;
  onSave: (settings: LlmSettings) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [draft, setDraft] = useState(settings);

  return (
    <>
        <DialogHeader>
          <DialogTitle>模型</DialogTitle>
          <DialogDescription>
            密钥只留在这台浏览器里。不填也会按原文分镜。模型只建议场景和挂在哪句原文上，不能改写台词。LongCat 的短调用会关闭思考。
          </DialogDescription>
        </DialogHeader>
        <div className="mb-3 flex gap-2">
          {Object.values(LLM_PRESETS).map((preset) => (
            <Button
              key={preset.label}
              variant="outline"
              size="sm"
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  baseUrl: preset.baseUrl,
                  model: preset.model,
                  disableThinking: preset.disableThinking,
                }))
              }
            >
              {preset.label}
            </Button>
          ))}
        </div>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="llm-base">接口地址</Label>
            <Input
              id="llm-base"
              value={draft.baseUrl}
              placeholder="https://api.deepseek.com"
              onChange={(event) => setDraft({ ...draft, baseUrl: event.target.value })}
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="llm-model">模型</Label>
            <Input
              id="llm-model"
              value={draft.model}
              placeholder="deepseek-chat"
              onChange={(event) => setDraft({ ...draft, model: event.target.value })}
              autoComplete="off"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="llm-key">API 密钥</Label>
            <Input
              id="llm-key"
              type="password"
              value={draft.apiKey}
              placeholder="不会写入仓库"
              onChange={(event) => setDraft({ ...draft, apiKey: event.target.value })}
              autoComplete="off"
            />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.disableThinking}
              onChange={(event) => setDraft({ ...draft, disableThinking: event.target.checked })}
            />
            关闭思考模式
          </label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              const next = { ...draft, apiKey: "" };
              setDraft(next);
              saveLlmSettings(next);
              onSave(next);
            }}
          >
            清除密钥
          </Button>
          <Button
            onClick={() => {
              saveLlmSettings(draft);
              onSave(draft);
              onOpenChange(false);
            }}
          >
            保存到本机
          </Button>
        </div>
    </>
  );
}

export function ExportDialog({
  open,
  onOpenChange,
  project,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  project: Project | null;
}) {
  const [longSide, setLongSide] = useState("1920");
  const [progress, setProgress] = useState(0);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) abortRef.current?.abort();
  }, [open]);

  async function start() {
    if (!project) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);
    setError(null);
    setResult(null);
    setProgress(0);
    try {
      const side = Number(longSide);
      const exported = await exportProjectMp4(project, {
        longSide: side,
        signal: controller.signal,
        onProgress: setProgress,
      });
      downloadBlob(exported.blob, `${fileBase(project.title)}-${exported.width}x${exported.height}.mp4`);
      const megabytes = (exported.blob.size / (1024 * 1024)).toFixed(1);
      setResult(`${exported.width}×${exported.height}，${megabytes} MB。${exported.note}`);
      setProgress(1);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") setError("已取消。");
      else setError(err instanceof Error ? err.message : "导出失败");
    } finally {
      setRunning(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>导出 MP4</DialogTitle>
          <DialogDescription>默认 16:9、H.264。有口播就写入这条声音，否则是静音 AAC。</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Label>尺寸</Label>
          <Select value={longSide} onValueChange={setLongSide} disabled={running}>
            <SelectTrigger aria-label="导出尺寸">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1920">1920×1080</SelectItem>
              <SelectItem value="1280">1280×720，文件更小</SelectItem>
            </SelectContent>
          </Select>
          {running ? (
            <div>
              <div className="mb-1 text-sm">正在逐帧绘制… {Math.round(progress * 100)}%</div>
              <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                <div className="h-full bg-primary" style={{ width: `${Math.round(progress * 100)}%` }} />
              </div>
            </div>
          ) : null}
          {error ? <p className="text-sm text-primary">{error}</p> : null}
          {result ? <p className="text-sm leading-relaxed">{result}</p> : null}
          <details className="text-xs leading-relaxed text-muted-foreground">
            <summary className="cursor-pointer">如果播放器抱怨没有音轨</summary>
            <p className="mt-2">用本机 ffmpeg 补一条静音 AAC，不重压视频：</p>
            <code className="mt-1 block overflow-x-auto rounded bg-secondary p-2">{FFMPEG_AAC_HINT}</code>
          </details>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          {running ? (
            <Button variant="outline" onClick={() => abortRef.current?.abort()}>
              取消
            </Button>
          ) : (
            <Button onClick={() => void start()} disabled={!project}>
              开始导出
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export interface ImageInsert {
  src: string;
  name: string;
  phrase: string;
  cue: AnchorCue;
  reveal: Exclude<RevealKind, "draw">;
  width: number;
  height: number;
}

export function ImageDialog({
  open,
  onOpenChange,
  sentence,
  manual = false,
  onInsert,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sentence: string;
  manual?: boolean;
  onInsert: (image: ImageInsert) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {open ? (
          <ImageForm key={sentence} sentence={sentence} manual={manual} onInsert={onInsert} onOpenChange={onOpenChange} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ImageForm({
  sentence,
  manual,
  onInsert,
  onOpenChange,
}: {
  sentence: string;
  manual: boolean;
  onInsert: (image: ImageInsert) => void;
  onOpenChange: (open: boolean) => void;
}) {
  const [phrase, setPhrase] = useState(sentence.length <= 12 ? sentence : "");
  const [cue, setCue] = useState<AnchorCue>("after");
  const [reveal, setReveal] = useState<Exclude<RevealKind, "draw">>("fly");
  const [fileName, setFileName] = useState("");
  const [src, setSrc] = useState("");
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const [error, setError] = useState<string | null>(null);

  function readFile(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      const data = typeof reader.result === "string" ? reader.result : "";
      const image = new Image();
      image.onload = () => {
        setSrc(data);
        setWidth(image.naturalWidth);
        setHeight(image.naturalHeight);
        setFileName(file.name);
        setError(null);
      };
      image.onerror = () => setError("这张图读不出来。");
      image.src = data;
    };
    reader.readAsDataURL(file);
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>插入图片</DialogTitle>
        <DialogDescription>
          {manual ? "选择图片和进入方式，再在画布上调整位置。" : "图片挂在这一句的原文上，在这几个字之后进来。"}
        </DialogDescription>
      </DialogHeader>
      {!manual ? <p className="rounded-md bg-secondary px-3 py-2 text-sm leading-relaxed">{sentence}</p> : null}
      <div className="space-y-3">
        {!manual ? <div className="space-y-1.5">
          <Label htmlFor="image-phrase">原文里的这几个字</Label>
          <Input
            id="image-phrase"
            value={phrase}
            placeholder="例如 50% 或 那张图"
            onChange={(event) => setPhrase(event.target.value)}
          />
        </div> : null}
        <div className="grid grid-cols-2 gap-3">
          {!manual ? <div className="space-y-1.5">
            <Label>出现时机</Label>
            <Select value={cue} onValueChange={(value) => setCue(value as AnchorCue)}>
              <SelectTrigger aria-label="出现时机">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="after">这几个字之后</SelectItem>
                <SelectItem value="at">说到这几个字时</SelectItem>
              </SelectContent>
            </Select>
          </div> : null}
          <div className="space-y-1.5">
            <Label>进来的方式</Label>
            <Select value={reveal} onValueChange={(value) => setReveal(value as Exclude<RevealKind, "draw">)}>
              <SelectTrigger aria-label="进来的方式">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="fly">飞入</SelectItem>
                <SelectItem value="fade">淡入</SelectItem>
                <SelectItem value="wipe">从左向右显现（保留彩色）</SelectItem>
                <SelectItem value="push">推入</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="image-file">图片文件</Label>
          <Input
            id="image-file"
            type="file"
            accept="image/*"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) readFile(file);
            }}
          />
          {fileName ? <p className="text-xs text-muted-foreground">{fileName}</p> : null}
        </div>
        {error ? <p className="text-sm text-primary">{error}</p> : null}
      </div>
      <div className="mt-4 flex justify-end">
        <Button
          disabled={!src || (!manual && !phrase.trim())}
          onClick={() => {
            const trimmed = phrase.trim();
            if (!manual && !sentence.includes(trimmed)) {
              setError("这一句里没有这几个字。");
              return;
            }
            onInsert({ src, name: fileName || "引用图片", phrase: trimmed, cue, reveal, width, height });
            onOpenChange(false);
          }}
        >
          {manual ? "插入画布" : "放到这一句"}
        </Button>
      </div>
    </>
  );
}
