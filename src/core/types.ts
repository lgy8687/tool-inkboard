export const PROJECT_VERSION = 1;

export interface Aspect {
  /** 相对宽度，例如 16。 */
  w: number;
  /** 相对高度，例如 9。 */
  h: number;
}

/** 镜头看向世界坐标的哪一块。高度由 viewWidth 和项目宽高比推出。 */
export interface Camera {
  cx: number;
  cy: number;
  viewWidth: number;
}

export type ElementKind = "icon" | "text" | "shape" | "arrow" | "image";

/** 笔画用 draw。引用图片用 fade / fly / push，不能当笔画描。 */
export type RevealKind = "draw" | "fade" | "fly" | "push" | "wipe";

export type AnchorCue = "at" | "after";

/** 元素挂在原文的哪一段上。phrase 必须是 script 里的连续原文。 */
export interface TextAnchor {
  start: number;
  end: number;
  phrase: string;
  /** 默认 after：这几个字出现之后再让元素进来。 */
  cue: AnchorCue;
}

export interface VectorElement {
  id: string;
  assetId: string;
  name: string;
  kind: ElementKind;
  /** 世界坐标里的左上角。 */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  camera?: Camera;
  pauseAfterMs?: number;
  cameraTransitionMs?: number;
  /** viewBox 坐标系里的描边路径。文字和引用图片为空。 */
  paths: string[];
  pathStyles?: Array<{ stroke?: string; fill?: string; strokeWidth?: number }>;
  viewBox: number;
  stroke: string;
  strokeWidth: number;
  text?: string;
  /** 缺省视为 draw，方便打开旧项目。引用图片必须是 fade、fly 或 push。 */
  reveal?: RevealKind;
  anchor?: TextAnchor;
  /** 引用图片的 data URL。只属于这一份项目，不是素材库笔画。 */
  imageSrc?: string;
  /** 同一场景里谁是主图形。布局用它分大小，不决定镜头切换。 */
  emphasis?: "primary" | "secondary";
  drawStartMs: number;
  drawEndMs: number;
}

export interface Beat {
  id: string;
  index: number;
  /** 一条弹幕，是原文里的一口气。 */
  text: string;
  /** 在 script 里的字符偏移。text === script.slice(start, end)。旧项目可以没有。 */
  start?: number;
  end?: number;
  cameraGroupId: string;
  /** 镜头开始移向这一句的时间。同一场景里的后续句与 drawStart 相同。 */
  cameraStartMs: number;
  drawStartMs: number;
  drawEndMs: number;
  pauseMs: number;
  elements: VectorElement[];
}

export interface CameraGroup {
  id: string;
  beatIds: string[];
  audioRange?: { startMs: number; endMs: number; source?: "estimate" | "manual" };
  /** 这一场景全部元素都放进去之后的镜头。 */
  camera: Camera;
  /** 场景后半还有元素进来时，先用稍紧的镜头，再轻轻拉开。不是新的一张幻灯片。 */
  introCamera?: Camera;
  widenAtMs?: number;
}

/**
 * 项目文档是唯一事实来源。
 * 流水线只读写这份数据；画布只按它播放，不再决定画什么。
 * script 是原文，播放时不会改写。
 */
export interface Project {
  version: typeof PROJECT_VERSION;
  id: string;
  title: string;
  /** 用户交来的原文，一个字不改。 */
  script: string;
  /** 可选的出处，例如文章链接。不参与播放。 */
  source?: string;
  aspect: Aspect;
  fps: number;
  /** 铺底色。播放和导出都读这个值。 */
  paper: string;
  /** 纸张预设 id，决定平涂的纸色。旧项目可以没有。 */
  paperId?: string;
  ink: string;
  accent: string;
  /** 一条弹幕一条字幕。同一段里的多条弹幕共用一个镜头。 */
  beats: Beat[];
  /** 一个镜头就是壁画上的一个场景。 */
  cameraGroups: CameraGroup[];
  durationMs: number;
  drawingTool?: "hand" | "pen" | "fountain" | "none";
  manualBoard?: boolean;
  defaultDrawDurationMs?: number;
  generatedBy: "mock" | "llm";
  warnings: string[];
  /**
   * 可选口播。有它时，字幕时间跟这段声音走，导出把声音写进 MP4。
   * 没有时仍是静音轨。
   */
  narration?: Narration;
}

export interface Narration {
  /** data URL，例如 data:audio/mpeg;base64,... */
  src: string;
  durationMs: number;
}

export interface PipelineImage {
  /** data URL。 */
  src: string;
  name?: string;
  /** 必须是原文里连续出现的几个字。对不上就不放，也不改写原文。 */
  phrase: string;
  reveal?: Exclude<RevealKind, "draw">;
  cue?: AnchorCue;
  width?: number;
  height?: number;
}

export interface LlmSettings {
  baseUrl: string;
  apiKey: string;
  model: string;
  disableThinking: boolean;
}

export interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
}
