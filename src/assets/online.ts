import type { LibraryAsset } from "./library.ts";

const TERMS: Record<string, string> = {
  汽车: "car", 车: "car", 网约车: "car taxi", 出租车: "taxi", 司机: "driver", 人: "user",
  人群: "users", 钱: "wallet", 金钱: "banknote", 收入: "coins", 支出: "receipt",
  订单: "clipboard", 手机: "smartphone", 时间: "clock", 疲惫: "battery low", 工作: "briefcase",
  房子: "house", 家: "house", 问题: "circle help", 地图: "map", 位置: "map pin", 箭头: "arrow",
  薪水: "banknote", 亏损: "trending-down", 利润: "chart-line", 账单: "receipt", 贷款: "landmark",
  乘客: "users", 客户: "users", 人物: "user", 老人: "user", 孩子: "baby", 家庭: "house",
  电动车: "bike", 油费: "fuel", 地点: "map-pin", 路线: "route", 路: "route", 导航: "navigation",
  睡觉: "bed", 加班: "clock", 休息: "coffee", 疲劳: "battery-low", 生病: "thermometer", 医院: "hospital",
  压力: "brain", 担心: "frown", 思考: "lightbulb", 想法: "lightbulb", 答案: "check", 数据: "chart-bar",
  合同: "file-text", 平台: "app-window", 目标: "target", 机会: "sparkles", 风险: "triangle-alert",
  开心: "smile", 伤心: "frown", 健康: "heart pulse", 心: "heart", 文档: "file text",
};

export interface OnlineIcon { id: string; label: string }

export async function searchOnlineIcons(query: string, signal: AbortSignal): Promise<OnlineIcon[]> {
  const trimmed = query.trim().toLowerCase();
  const term = TERMS[trimmed] ?? trimmed;
  if (!term) return [];
  if (/[\u3400-\u9fff]/.test(term)) return [];
  const params = new URLSearchParams({ query: term, prefix: "lucide", limit: "48" });
  const response = await fetch(`https://api.iconify.design/search?${params}`, { signal });
  if (!response.ok) throw new Error("素材搜索暂不可用");
  const data: unknown = await response.json();
  if (!data || typeof data !== "object" || !("icons" in data) || !Array.isArray(data.icons)) return [];
  return data.icons.filter((id): id is string => typeof id === "string" && /^lucide:[a-z0-9-]+$/.test(id))
    .map((id) => ({ id, label: id.slice(7).replaceAll("-", " ") }));
}

export async function loadOnlineIcon(icon: OnlineIcon): Promise<LibraryAsset> {
  if (!/^lucide:[a-z0-9-]+$/.test(icon.id)) throw new Error("素材名称无效");
  const response = await fetch(`https://api.iconify.design/${icon.id.replace(":", "/")}.svg`);
  if (!response.ok) throw new Error("素材加载失败");
  return parseLineSvg(await response.text(), icon.id, icon.label);
}

export function parseLineSvg(source: string, id: string, name: string): LibraryAsset {
  const svg = new DOMParser().parseFromString(source, "image/svg+xml");
  const root = svg.documentElement;
  const parts = (root.getAttribute("viewBox") ?? "0 0 24 24").split(/[ ,]+/).map(Number);
  if (parts.length !== 4 || parts[0] !== 0 || parts[1] !== 0 || parts[2] !== parts[3] || parts[2]! <= 0) throw new Error("不支持此素材的画布尺寸");
  const paths: string[] = [];
  const pathStyles: NonNullable<LibraryAsset["pathStyles"]> = [];
  if (root.querySelector("defs, mask, clipPath, filter, linearGradient, radialGradient, image, use, text, style, [opacity], [fill-opacity], [stroke-opacity]")) {
    throw new Error("此 SVG 含渐变、透明度、滤镜或嵌入内容，暂不能作为线稿导入。请用「插入图片」保留原色。");
  }
  const property = (node: Element, name: string): string | undefined => {
    let current: Element | null = node;
    while (current) {
      const style = current.getAttribute("style");
      const match = style?.split(";").map((part) => part.trim()).find((part) => part.startsWith(name + ":"));
      const value = match ? match.slice(name.length + 1).trim() : current.getAttribute(name);
      if (value) return value;
      current = current.parentElement;
    }
    return undefined;
  };
  for (const node of root.querySelectorAll("path, line, polyline, polygon, rect, circle, ellipse")) {
    if (node.closest("[transform]")) throw new Error("暂不支持带变换的素材");
    const before = paths.length;
    const n = (name: string, fallback = 0) => Number(node.getAttribute(name) ?? fallback);
    switch (node.tagName.toLowerCase()) {
      case "path": if (node.getAttribute("d")) paths.push(node.getAttribute("d")!); break;
      case "line": paths.push(`M ${n("x1")} ${n("y1")} L ${n("x2")} ${n("y2")}`); break;
      case "polyline":
      case "polygon": {
        const points = node.getAttribute("points")?.trim().split(/[\s,]+/).map(Number) ?? [];
        if (points.length >= 4 && points.every(Number.isFinite)) paths.push(`M ${points[0]} ${points[1]} ${points.slice(2).map((v, i) => `${i % 2 === 0 ? "L " : ""}${v}`).join(" ")} ${node.tagName.toLowerCase() === "polygon" ? "Z" : ""}`);
        break;
      }
      case "rect": { const x=n("x"), y=n("y"), w=n("width"), h=n("height"), r=Math.min(n("rx"),w/2,h/2); paths.push(r ? `M ${x+r} ${y} H ${x+w-r} Q ${x+w} ${y} ${x+w} ${y+r} V ${y+h-r} Q ${x+w} ${y+h} ${x+w-r} ${y+h} H ${x+r} Q ${x} ${y+h} ${x} ${y+h-r} V ${y+r} Q ${x} ${y} ${x+r} ${y} Z` : `M ${x} ${y} h ${w} v ${h} h ${-w} Z`); break; }
      case "circle":
      case "ellipse": { const x=n("cx"),y=n("cy"),rx=n("r",n("rx")),ry=n("r",n("ry")); paths.push(`M ${x-rx} ${y} a ${rx} ${ry} 0 1 0 ${2*rx} 0 a ${rx} ${ry} 0 1 0 ${-2*rx} 0`); break; }
    }
    if (paths.length > before) {
      const fill = property(node, "fill") ?? "black";
      const stroke = property(node, "stroke") ?? "none";
      const strokeWidth = Number(property(node, "stroke-width") ?? 1);
      if ([fill, stroke].some((value) => /url\(|var\(/i.test(value)) || !Number.isFinite(strokeWidth)) {
        throw new Error("此 SVG 使用复杂颜色，请用「插入图片」保留原色。");
      }
      pathStyles.push({ fill, stroke, strokeWidth });
    }
  }
  if (!paths.length) throw new Error("此素材没有可绘制的线条");
  return { id, name, kind: "icon", category: "在线线稿", keywords: [], viewBox: parts[2]!, strokeWidth: 2, paths, pathStyles };
}
