export const PALETTE = {
  /** 默认糙纸。比纯白沉，也不是牛皮纸那种深棕。 */
  paper: "#e3cfaa",
  ink: "#241c16",
  accent: "#a33b32",
  desk: "#cbb89a",
};

/** 素材自带的默认墨色。没写的图标仍用墨色，箭头仍用强调色。 */
export const INK_COLORS = {
  check: "#2c7a45",
  cross: "#c5362c",
  alert: "#c5362c",
  heart: "#c24b5a",
  star: "#c4922a",
  spark: "#d0892a",
  sun: "#c9842a",
  bulb: "#d0892a",
  plant: "#3c7a48",
  coin: "#b8862f",
  rain: "#4d7394",
  target: "#a33b32",
} as const;

export interface PaperPreset {
  id: string;
  name: string;
  color: string;
  /** 纤维叠上去之后的强弱。数字小一点，导出时不容易糊成噪点。 */
  grain: number;
  /** 纤维多少。 */
  density: number;
  /** 纤维的 RGB，不含透明度。 */
  fiber: string;
  /** 纸边暗角。 */
  vignette: string;
}

export const PAPER_PRESETS: readonly PaperPreset[] = [
  {
    id: "rough",
    name: "糙纸",
    color: "#e3cfaa",
    grain: 1,
    density: 1.15,
    fiber: "112, 78, 40",
    vignette: "rgba(102, 72, 36, 0.11)",
  },
  {
    id: "rice",
    name: "宣纸",
    color: "#f4efe4",
    grain: 0.55,
    density: 0.48,
    fiber: "128, 110, 82",
    vignette: "rgba(110, 90, 60, 0.05)",
  },
  {
    id: "kraft",
    name: "牛皮纸",
    color: "#c4a36e",
    grain: 0.9,
    density: 1,
    fiber: "92, 58, 24",
    vignette: "rgba(74, 44, 16, 0.13)",
  },
  {
    id: "gray",
    name: "浅灰",
    color: "#d7d4ce",
    grain: 0.62,
    density: 0.62,
    fiber: "88, 84, 76",
    vignette: "rgba(52, 50, 46, 0.07)",
  },
  {
    id: "cream",
    name: "米白",
    color: "#f3ead7",
    grain: 0.42,
    density: 0.4,
    fiber: "120, 96, 64",
    vignette: "rgba(90, 60, 30, 0.06)",
  },
];

export const DEFAULT_PAPER_ID = "rough";

export const DEFAULT_ASPECT = { w: 16, h: 9 };
export const DEFAULT_FPS = 30;

export function paperPreset(id: string | undefined): PaperPreset | undefined {
  return PAPER_PRESETS.find((item) => item.id === id);
}

/** 铺色以项目里的 paper 为准；纹理跟着纸张预设。 */
export function resolvePaper(project: { paper: string; paperId?: string }): PaperPreset {
  const known =
    paperPreset(project.paperId) ??
    PAPER_PRESETS.find((item) => item.color.toLowerCase() === project.paper.toLowerCase());
  if (!known) {
    return {
      id: "custom",
      name: "自定义",
      color: project.paper,
      grain: 0.75,
      density: 0.8,
      fiber: "96, 72, 40",
      vignette: "rgba(96, 72, 40, 0.08)",
    };
  }
  return { ...known, color: project.paper || known.color };
}

export function paperChoiceId(project: { paper: string; paperId?: string }): string {
  if (project.paperId && paperPreset(project.paperId)) return project.paperId;
  return PAPER_PRESETS.find((item) => item.color.toLowerCase() === project.paper.toLowerCase())?.id ?? DEFAULT_PAPER_ID;
}
