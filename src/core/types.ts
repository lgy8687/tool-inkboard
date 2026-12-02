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

export type ElementKind = "icon" | "text" | "shape" | "arrow";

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
  /** viewBox 坐标系里的描边路径。文字元素为空。 */
  paths: string[];
  viewBox: number;
  stroke: string;
  strokeWidth: number;
  text?: string;
  drawStartMs: number;
  drawEndMs: number;
}

export interface Beat {
  id: string;
  index: number;
  text: string;
  cameraGroupId: string;
  /** 镜头开始移向这一拍的时间。同一镜头内的后续拍与 drawStart 相同。 */
  cameraStartMs: number;
  drawStartMs: number;
  drawEndMs: number;
  pauseMs: number;
  elements: VectorElement[];
}

export interface CameraGroup {
  id: string;
  beatIds: string[];
  camera: Camera;
}

/**
 * 项目文档是唯一事实来源。
 * 流水线只读写这份数据；画布只按它播放，不再决定画什么。
 */
export interface Project {
  version: typeof PROJECT_VERSION;
  id: string;
  title: string;
  script: string;
  aspect: Aspect;
  fps: number;
  /** 铺底色。播放和导出都读这个值。 */
  paper: string;
  /** 纸张预设 id，决定纤维纹理。旧项目可以没有。 */
  paperId?: string;
  ink: string;
  accent: string;
  beats: Beat[];
  cameraGroups: CameraGroup[];
  durationMs: number;
  generatedBy: "mock" | "llm";
  warnings: string[];
}

export interface Concept {
  term: string;
  hint?: string;
}

export interface BeatAnnotation {
  concepts: Concept[];
  label: string;
  sameFrameAsPrevious: boolean;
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
