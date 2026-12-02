import type { ElementKind } from "../core/types.ts";

/**
 * 原创简笔素材。路径是为本项目画的，不是从任何商业白板软件提取的。
 * 许可：这些路径可随本仓库使用、修改。字形字体马善政毛笔楷书另循 SIL OFL。
 * 以后要扩充素材库时，往 LIBRARY 加一项，并写上中文 keywords 即可。
 */

export interface LibraryAsset {
  id: string;
  name: string;
  kind: ElementKind;
  category: string;
  keywords: string[];
  viewBox: number;
  strokeWidth: number;
  paths: string[];
}

function n(value: number): string {
  return (Math.round(value * 10) / 10).toString();
}

function circle(cx: number, cy: number, r: number): string {
  const x0 = n(cx + r);
  const x1 = n(cx - r);
  const y = n(cy);
  return `M ${x0} ${y} A ${r} ${r} 0 1 1 ${x1} ${y} A ${r} ${r} 0 1 1 ${x0} ${y}`;
}

function ray(cx: number, cy: number, r0: number, r1: number, deg: number): string {
  const a = (deg * Math.PI) / 180;
  const x0 = cx + r0 * Math.cos(a);
  const y0 = cy + r0 * Math.sin(a);
  const x1 = cx + r1 * Math.cos(a);
  const y1 = cy + r1 * Math.sin(a);
  return `M ${n(x0)} ${n(y0)} L ${n(x1)} ${n(y1)}`;
}

function rays(cx: number, cy: number, r0: number, r1: number, count: number): string[] {
  const paths: string[] = [];
  for (let i = 0; i < count; i += 1) {
    paths.push(ray(cx, cy, r0, r1, (360 / count) * i - 90));
  }
  return paths;
}

const VB = 100;
const SW = 4.5;

export const LIBRARY: LibraryAsset[] = [
  {
    id: "label",
    name: "文字",
    kind: "text",
    category: "文字",
    keywords: [],
    viewBox: VB,
    strokeWidth: SW,
    paths: [],
  },
  {
    id: "person",
    name: "人",
    kind: "icon",
    category: "人物",
    keywords: ["站起来", "懒", "人"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [
      circle(50, 24, 12),
      "M 50 36 L 50 64",
      "M 28 48 L 72 48",
      "M 50 64 L 32 90",
      "M 50 64 L 68 90",
    ],
  },
  {
    id: "footsteps",
    name: "脚步",
    kind: "icon",
    category: "人物",
    keywords: ["走到", "走开", "走路", "走"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [
      "M 28 34 C 28 22 46 20 50 32 C 54 46 36 50 28 42 Z",
      "M 54 60 C 54 48 72 46 76 58 C 80 72 62 76 54 68 Z",
    ],
  },
  {
    id: "cup",
    name: "杯子",
    kind: "icon",
    category: "物品",
    keywords: ["咖啡", "杯子", "喝茶"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [
      "M 24 40 H 70",
      "M 28 40 L 34 78 Q 48 90 64 78 L 70 40",
      "M 70 50 C 90 50 90 72 70 72",
      "M 36 30 C 40 20 32 16 36 10",
      "M 50 28 C 54 16 46 12 50 6",
    ],
  },
  {
    id: "kettle",
    name: "水壶",
    kind: "icon",
    category: "物品",
    keywords: ["水壶", "烧开", "热水", "开水"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [
      "M 32 50 C 28 82 74 84 74 52",
      "M 34 50 H 70",
      "M 46 50 L 46 40 H 58 L 58 50",
      "M 74 56 C 94 50 92 34 76 32",
      "M 34 54 C 12 50 14 76 36 72",
    ],
  },
  {
    id: "clock",
    name: "闹钟",
    kind: "icon",
    category: "物品",
    keywords: ["番茄钟", "闹钟", "分钟", "小时", "时间"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [
      circle(50, 54, 30),
      "M 38 22 L 32 12",
      "M 62 22 L 68 12",
      "M 32 14 H 24",
      "M 68 14 H 76",
      "M 50 54 L 50 34",
      "M 50 54 L 66 62",
    ],
  },
  {
    id: "sun",
    name: "太阳",
    kind: "icon",
    category: "物品",
    keywords: ["阳光", "太阳", "晴天"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [circle(50, 50, 16), ...rays(50, 50, 24, 40, 8)],
  },
  {
    id: "window",
    name: "窗户",
    kind: "icon",
    category: "物品",
    keywords: ["窗边", "窗户", "窗口", "窗"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [
      "M 20 20 H 80 V 74 H 20 Z",
      "M 50 20 V 74",
      "M 20 47 H 80",
      "M 12 80 H 88",
    ],
  },
  {
    id: "document",
    name: "纸",
    kind: "icon",
    category: "物品",
    keywords: ["任务", "文案", "纸上", "纸"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [
      "M 28 12 H 62 L 80 30 V 88 H 28 Z",
      "M 62 12 V 30 H 80",
      "M 40 46 H 68",
      "M 40 58 H 68",
      "M 40 70 H 56",
    ],
  },
  {
    id: "pen",
    name: "笔",
    kind: "icon",
    category: "物品",
    keywords: ["下一笔", "画出来", "写下", "笔", "画"],
    viewBox: VB,
    strokeWidth: SW,
    paths: ["M 72 14 L 84 26 L 36 84 L 18 88 L 24 70 Z", "M 64 24 L 74 34"],
  },
  {
    id: "lightbulb",
    name: "灯泡",
    kind: "icon",
    category: "物品",
    keywords: ["灵感", "想法", "明白"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [
      "M 50 16 C 30 16 26 38 36 52 C 40 58 40 62 40 66 H 60 C 60 62 60 58 64 52 C 74 38 70 16 50 16",
      "M 42 72 H 58",
      "M 44 80 H 56",
      ...rays(50, 36, 28, 38, 6),
    ],
  },
  {
    id: "book",
    name: "书",
    kind: "icon",
    category: "物品",
    keywords: ["阅读", "学习", "书"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [
      "M 50 24 C 36 16 16 22 16 32 V 82 C 22 74 38 74 50 82",
      "M 50 24 C 64 16 84 22 84 32 V 82 C 78 74 62 74 50 82",
      "M 50 24 V 82",
    ],
  },
  {
    id: "key",
    name: "钥匙",
    kind: "icon",
    category: "物品",
    keywords: ["秘密", "关键", "钥匙"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [circle(34, 40, 16), "M 50 40 H 88", "M 72 40 V 54", "M 82 40 V 52"],
  },
  {
    id: "home",
    name: "房子",
    kind: "icon",
    category: "物品",
    keywords: ["回家", "房子", "家里"],
    viewBox: VB,
    strokeWidth: SW,
    paths: ["M 12 46 L 50 16 L 88 46", "M 24 44 V 86 H 76 V 44", "M 44 86 V 62 H 58 V 86"],
  },
  {
    id: "plant",
    name: "植物",
    kind: "icon",
    category: "物品",
    keywords: ["生长", "植物", "发芽"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [
      "M 36 64 H 66 L 60 90 H 42 Z",
      "M 50 64 V 36",
      "M 50 52 C 28 48 26 28 44 32",
      "M 50 42 C 74 36 76 18 56 24",
    ],
  },
  {
    id: "gear",
    name: "齿轮",
    kind: "icon",
    category: "物品",
    keywords: ["方法", "机制", "设置"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [circle(50, 50, 16), circle(50, 50, 7), ...rays(50, 50, 24, 40, 8)],
  },
  {
    id: "bubble",
    name: "对话框",
    kind: "icon",
    category: "标记",
    keywords: ["一句", "句话", "说话"],
    viewBox: VB,
    strokeWidth: SW,
    paths: ["M 16 18 H 84 V 62 H 46 L 28 82 L 34 62 H 16 Z"],
  },
  {
    id: "question",
    name: "问号",
    kind: "icon",
    category: "标记",
    keywords: ["为什么", "不清楚", "问题", "怎么"],
    viewBox: VB,
    strokeWidth: SW,
    paths: ["M 34 38 C 34 18 72 16 72 38 C 72 54 54 52 50 66", "M 50 78 V 84"],
  },
  {
    id: "check",
    name: "勾",
    kind: "icon",
    category: "标记",
    keywords: ["做完", "只做", "完成", "做到"],
    viewBox: VB,
    strokeWidth: 6,
    paths: ["M 16 52 L 40 76 L 84 26"],
  },
  {
    id: "target",
    name: "靶心",
    kind: "icon",
    category: "标记",
    keywords: ["一件事", "目标", "聚焦"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [circle(50, 50, 36), circle(50, 50, 22), circle(50, 50, 8)],
  },
  {
    id: "star",
    name: "星",
    kind: "icon",
    category: "标记",
    keywords: ["重点", "重要"],
    viewBox: VB,
    strokeWidth: SW,
    paths: ["M 50 12 L 60 38 L 88 38 L 66 56 L 74 84 L 50 68 L 26 84 L 34 56 L 12 38 L 40 38 Z"],
  },
  {
    id: "heart",
    name: "心",
    kind: "icon",
    category: "标记",
    keywords: ["喜欢", "开心"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [
      "M 50 82 C 18 58 12 36 28 26 C 40 18 48 26 50 34 C 52 26 60 18 72 26 C 88 36 82 58 50 82",
    ],
  },
  {
    id: "spark",
    name: "闪光",
    kind: "icon",
    category: "标记",
    keywords: ["开始"],
    viewBox: VB,
    strokeWidth: SW,
    paths: rays(50, 50, 12, 40, 8),
  },
  {
    id: "eye",
    name: "眼睛",
    kind: "icon",
    category: "标记",
    keywords: ["一眼", "看见", "看到", "看"],
    viewBox: VB,
    strokeWidth: SW,
    paths: ["M 8 50 C 24 28 76 28 92 50 C 76 72 24 72 8 50", circle(50, 50, 10)],
  },
  {
    id: "list",
    name: "清单",
    kind: "icon",
    category: "标记",
    keywords: ["步骤", "清单", "回合", "列表"],
    viewBox: VB,
    strokeWidth: SW,
    paths: ["M 18 28 H 28", "M 36 28 H 84", "M 18 50 H 28", "M 36 50 H 84", "M 18 72 H 28", "M 36 72 H 70"],
  },
  {
    id: "flag",
    name: "旗",
    kind: "icon",
    category: "标记",
    keywords: ["起点", "旗帜"],
    viewBox: VB,
    strokeWidth: SW,
    paths: ["M 30 12 V 90", "M 30 16 H 78 L 66 34 L 78 50 H 30"],
  },
  {
    id: "cloud",
    name: "云",
    kind: "icon",
    category: "标记",
    keywords: ["休息", "放松", "喘口气"],
    viewBox: VB,
    strokeWidth: SW,
    paths: [
      "M 28 66 C 12 66 12 46 28 44 C 30 26 52 24 58 40 C 76 32 92 48 80 62 C 94 68 86 82 70 80 H 32 C 16 80 14 70 28 66",
    ],
  },
  {
    id: "mountain",
    name: "远山",
    kind: "icon",
    category: "标记",
    keywords: ["远处", "远方", "山"],
    viewBox: VB,
    strokeWidth: SW,
    paths: ["M 6 82 L 36 30 L 52 54 L 70 22 L 96 82 Z"],
  },
  {
    id: "arrow-right",
    name: "箭头",
    kind: "arrow",
    category: "箭头",
    keywords: ["下一步", "箭头"],
    viewBox: VB,
    strokeWidth: 6,
    paths: ["M 12 50 H 74", "M 58 30 L 86 50 L 58 70"],
  },
  {
    id: "arrow-curved",
    name: "弯箭头",
    kind: "arrow",
    category: "箭头",
    keywords: ["绕一下", "转个弯", "循环"],
    viewBox: VB,
    strokeWidth: 6,
    paths: ["M 22 74 C 20 28 72 24 78 46", "M 62 30 L 84 42 L 60 54"],
  },
  {
    id: "shape-circle",
    name: "圆",
    kind: "shape",
    category: "形状",
    keywords: [],
    viewBox: VB,
    strokeWidth: SW,
    paths: [circle(50, 50, 36)],
  },
  {
    id: "shape-square",
    name: "方",
    kind: "shape",
    category: "形状",
    keywords: [],
    viewBox: VB,
    strokeWidth: SW,
    paths: ["M 18 18 H 82 V 82 H 18 Z"],
  },
  {
    id: "shape-triangle",
    name: "三角",
    kind: "shape",
    category: "形状",
    keywords: [],
    viewBox: VB,
    strokeWidth: SW,
    paths: ["M 50 14 L 88 84 H 12 Z"],
  },
  {
    id: "shape-diamond",
    name: "菱形",
    kind: "shape",
    category: "形状",
    keywords: [],
    viewBox: VB,
    strokeWidth: SW,
    paths: ["M 50 10 L 90 50 L 50 90 L 10 50 Z"],
  },
];

const BY_ID = new Map(LIBRARY.map((asset) => [asset.id, asset]));

export function getAsset(id: string): LibraryAsset | undefined {
  return BY_ID.get(id);
}

export const SHAPE_IDS = ["shape-circle", "shape-square", "shape-triangle", "shape-diamond"] as const;

export function assetsForPicker(): LibraryAsset[] {
  return LIBRARY.filter((asset) => asset.id !== "label");
}
