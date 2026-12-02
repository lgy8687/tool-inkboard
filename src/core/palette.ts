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
  /** 平涂的纸色。画面不再叠纤维、条纹或暗角。 */
  color: string;
}

export const PAPER_PRESETS: readonly PaperPreset[] = [
  { id: "rough", name: "糙纸", color: "#e3cfaa" },
  { id: "rice", name: "宣纸", color: "#f4efe4" },
  { id: "kraft", name: "牛皮纸", color: "#c4a36e" },
  { id: "gray", name: "浅灰", color: "#d7d4ce" },
  { id: "cream", name: "米白", color: "#f3ead7" },
];

export const DEFAULT_PAPER_ID = "rough";

export const DEFAULT_ASPECT = { w: 16, h: 9 };
export const DEFAULT_FPS = 30;

export function paperPreset(id: string | undefined): PaperPreset | undefined {
  return PAPER_PRESETS.find((item) => item.id === id);
}

/** 铺色以项目里的 paper 为准。纸张预设只决定这一块平色。 */
export function resolvePaper(project: { paper: string; paperId?: string }): PaperPreset {
  const known =
    paperPreset(project.paperId) ??
    PAPER_PRESETS.find((item) => item.color.toLowerCase() === project.paper.toLowerCase());
  if (!known) {
    return {
      id: "custom",
      name: "自定义",
      color: project.paper,
    };
  }
  return { ...known, color: project.paper || known.color };
}

export function paperChoiceId(project: { paper: string; paperId?: string }): string {
  if (project.paperId && paperPreset(project.paperId)) return project.paperId;
  return PAPER_PRESETS.find((item) => item.color.toLowerCase() === project.paper.toLowerCase())?.id ?? DEFAULT_PAPER_ID;
}
