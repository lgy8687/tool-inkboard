import { describe, expect, it } from "vitest";
import { LIBRARY, getAsset } from "../assets/library.ts";
import { splitScript } from "./ingest.ts";
import { buildChatBody, chatCompletionsUrl, shouldDisableThinking } from "./llm.ts";
import { outputSize } from "./layout.ts";
import { conceptsFromText } from "./matcher.ts";
import { runPipeline } from "./orchestrator.ts";
import { DEFAULT_PAPER_ID, INK_COLORS, PAPER_PRESETS, paperPreset, resolvePaper } from "./palette.ts";
import { moveElement, replaceElement, setPaper } from "./project.ts";
import { SAMPLE_SCRIPT } from "./sample.ts";
import { cameraAt } from "./timing.ts";

describe("文案切拍", () => {
  it("按句号和换行切开，逗号留在同一拍", () => {
    expect(splitScript("先写下来，再去做。\n\n然后休息。")).toEqual(["先写下来，再去做。", "然后休息。"]);
  });
});

describe("本地流水线", () => {
  it("示例文案变成多拍、每拍多个矢量元素", async () => {
    const project = await runPipeline(SAMPLE_SCRIPT, { llm: null });
    expect(project.generatedBy).toBe("mock");
    expect(project.beats.length).toBeGreaterThan(5);
    expect(project.cameraGroups.length).toBeGreaterThan(1);
    expect(project.cameraGroups.some((group) => group.beatIds.length === 2)).toBe(true);

    for (const beat of project.beats) {
      expect(beat.elements.length).toBeGreaterThanOrEqual(2);
      expect(beat.elements.some((element) => element.kind === "text")).toBe(true);
      expect(beat.elements.some((element) => element.kind !== "text" && element.paths.length > 0)).toBe(true);
    }

    let cursor = 0;
    for (const beat of project.beats) {
      expect(beat.cameraStartMs).toBeGreaterThanOrEqual(cursor === 0 ? 0 : 0);
      expect(beat.drawStartMs).toBeGreaterThanOrEqual(beat.cameraStartMs);
      let drawCursor = beat.drawStartMs;
      for (const element of beat.elements) {
        expect(element.drawStartMs).toBeGreaterThanOrEqual(drawCursor);
        expect(element.drawEndMs).toBeGreaterThan(element.drawStartMs);
        drawCursor = element.drawEndMs;
      }
      cursor = beat.drawEndMs;
    }
    expect(project.durationMs).toBeGreaterThan(cursor);

    for (let index = 1; index < project.cameraGroups.length; index += 1) {
      const previous = project.cameraGroups[index - 1];
      const current = project.cameraGroups[index];
      expect(current?.camera.cx).toBeGreaterThan(previous?.camera.cx ?? 0);
    }
  });

  it("同一镜头里的两拍之间不移动摄影机", async () => {
    const project = await runPipeline(SAMPLE_SCRIPT, { llm: null });
    const group = project.cameraGroups.find((item) => item.beatIds.length > 1);
    expect(group).toBeTruthy();
    const beats = (group?.beatIds ?? []).map((id) => project.beats.find((beat) => beat.id === id));
    const first = beats[0];
    const second = beats[1];
    expect(first && second).toBeTruthy();
    if (!first || !second) return;
    expect(second.drawStartMs).toBe(second.cameraStartMs);
    const before = cameraAt(project, first.drawEndMs);
    const after = cameraAt(project, second.drawStartMs);
    expect(after.cx).toBeCloseTo(before.cx);
    expect(after.viewWidth).toBeCloseTo(before.viewWidth);
  });

  it("换镜头时摄影机停在两帧之间", async () => {
    const project = await runPipeline(SAMPLE_SCRIPT, { llm: null });
    const nextGroup = project.cameraGroups[1];
    const beat = project.beats.find((item) => item.cameraGroupId === nextGroup?.id);
    expect(beat).toBeTruthy();
    if (!beat || !nextGroup) return;
    expect(beat.drawStartMs).toBeGreaterThan(beat.cameraStartMs);
    const mid = (beat.cameraStartMs + beat.drawStartMs) / 2;
    const camera = cameraAt(project, mid);
    const from = project.cameraGroups[0]?.camera.cx ?? 0;
    expect(camera.cx).toBeGreaterThan(Math.min(from, nextGroup.camera.cx));
    expect(camera.cx).toBeLessThan(Math.max(from, nextGroup.camera.cx));
  });

  it("替换和移动只改那一个元素", async () => {
    const project = await runPipeline(SAMPLE_SCRIPT, { llm: null });
    const beat = project.beats[0];
    const element = beat?.elements.find((item) => item.kind !== "text");
    expect(beat && element).toBeTruthy();
    if (!beat || !element) return;
    const replaced = replaceElement(project, beat.id, element.id, "star");
    const next = replaced.beats[0]?.elements.find((item) => item.id === element.id);
    expect(next?.assetId).toBe("star");
    expect(next?.paths.length).toBeGreaterThan(0);
    expect(replaced.beats[1]?.elements.map((item) => item.assetId)).toEqual(project.beats[1]?.elements.map((item) => item.assetId));
    const moved = moveElement(replaced, beat.id, element.id, 40, 80, true);
    const placed = moved.beats[0]?.elements.find((item) => item.id === element.id);
    expect(placed?.x).toBe(40);
    expect(placed?.y).toBe(80);
  });

  it("输出尺寸跟着宽高比走", () => {
    expect(outputSize({ w: 16, h: 9 }, 1920)).toEqual({ width: 1920, height: 1080 });
    expect(outputSize({ w: 9, h: 16 }, 1920)).toEqual({ width: 1080, height: 1920 });
  });

  it("新项目默认是糙纸，切换预设会写进文档", async () => {
    const project = await runPipeline("先写下来。", { llm: null });
    const rough = paperPreset(DEFAULT_PAPER_ID);
    expect(project.paperId).toBe("rough");
    expect(project.paper).toBe(rough?.color);
    expect(project.paper.toLowerCase()).not.toBe("#ffffff");
    const kraft = setPaper(project, "kraft");
    expect(kraft.paperId).toBe("kraft");
    expect(kraft.paper).toBe(paperPreset("kraft")?.color);
    expect(kraft.beats[0]?.id).toBe(project.beats[0]?.id);
    expect(setPaper(project, "没有这种纸")).toBe(project);
    expect(PAPER_PRESETS.map((item) => item.name)).toEqual(["糙纸", "宣纸", "牛皮纸", "浅灰", "米白"]);
  });

  it("打勾是绿色，打叉是红色，替换时带着素材颜色", async () => {
    const project = await runPipeline("先打勾。再打叉。", { llm: null });
    const check = project.beats.flatMap((beat) => beat.elements).find((element) => element.assetId === "check");
    const cross = project.beats.flatMap((beat) => beat.elements).find((element) => element.assetId === "cross");
    expect(check?.stroke).toBe(INK_COLORS.check);
    expect(cross?.stroke).toBe(INK_COLORS.cross);
    expect(check?.paths.length).toBeGreaterThan(0);
    expect(cross?.paths.length).toBeGreaterThan(0);
    const beat = project.beats[0];
    const element = beat?.elements.find((item) => item.kind !== "text");
    expect(beat && element).toBeTruthy();
    if (!beat || !element) return;
    const starred = replaceElement(project, beat.id, element.id, "star");
    expect(starred.beats[0]?.elements.find((item) => item.id === element.id)?.stroke).toBe(INK_COLORS.star);
    const marked = replaceElement(starred, beat.id, element.id, "cross");
    expect(marked.beats[0]?.elements.find((item) => item.id === element.id)?.stroke).toBe(INK_COLORS.cross);
  });
});

describe("纸色", () => {
  it("旧文档没有 paperId 时按颜色找回预设，手改的纸色仍然铺底", () => {
    expect(resolvePaper({ paper: "#f3ead7" }).id).toBe("cream");
    const edited = resolvePaper({ paper: "#112233", paperId: "gray" });
    expect(edited.id).toBe("gray");
    expect(edited.color).toBe("#112233");
    expect(edited.density).toBe(paperPreset("gray")?.density);
    expect(resolvePaper({ paper: "#112233" }).id).toBe("custom");
  });
});

describe("模型请求", () => {
  it("LongCat 短调用强制关闭思考", () => {
    const settings = {
      baseUrl: "https://api.longcat.chat/openai/v1",
      apiKey: "secret",
      model: "LongCat-2.5",
      disableThinking: false,
    };
    expect(shouldDisableThinking(settings)).toBe(true);
    expect(chatCompletionsUrl(settings.baseUrl)).toBe("https://api.longcat.chat/openai/v1/chat/completions");
    expect(chatCompletionsUrl("https://api.longcat.chat/openai")).toBe(
      "https://api.longcat.chat/openai/v1/chat/completions",
    );
    const body = buildChatBody(settings, [{ role: "user", content: "hi" }], 200);
    expect(body.thinking).toEqual({ type: "disabled" });
    expect(JSON.stringify(body)).not.toContain("secret");
  });

  it("DeepSeek 地址按 OpenAI 兼容路径拼接", () => {
    expect(chatCompletionsUrl("https://api.deepseek.com")).toBe("https://api.deepseek.com/chat/completions");
    expect(
      shouldDisableThinking({
        baseUrl: "https://api.deepseek.com",
        apiKey: "",
        model: "deepseek-chat",
        disableThinking: false,
      }),
    ).toBe(false);
  });
});

describe("素材库", () => {
  it("每个图形都有可描边的路径，且 id 不重复", () => {
    const ids = new Set<string>();
    for (const asset of LIBRARY) {
      expect(ids.has(asset.id)).toBe(false);
      ids.add(asset.id);
      if (asset.kind === "text") continue;
      expect(asset.paths.length).toBeGreaterThan(0);
      for (const path of asset.paths) expect(path.startsWith("M ")).toBe(true);
    }
  });

  it("关键词不撞车，勾和叉有默认颜色", () => {
    const seen = new Map<string, string>();
    for (const asset of LIBRARY) {
      for (const keyword of asset.keywords) {
        expect(seen.has(keyword), `${keyword} 同时属于 ${seen.get(keyword)} 和 ${asset.id}`).toBe(false);
        seen.set(keyword, asset.id);
      }
    }
    expect(getAsset("check")?.stroke).toBe(INK_COLORS.check);
    expect(getAsset("cross")?.stroke).toBe(INK_COLORS.cross);
    expect(getAsset("cross")?.name).toBe("打叉");
  });

  it("汽车、房子、书和日常名词能对上素材", () => {
    expect(conceptsFromText("汽车停在大楼旁边").map((item) => item.hint)).toEqual(["car", "building"]);
    expect(conceptsFromText("骑上自行车，读一本书").map((item) => item.hint)).toEqual(["bicycle", "book"]);
    expect(conceptsFromText("笔记本电脑放在书架上").map((item) => item.hint)).toEqual(["laptop", "bookshelf"]);
    expect(conceptsFromText("回家打开一本书").map((item) => item.hint)).toEqual(
      expect.arrayContaining(["home", "book"]),
    );
    expect(conceptsFromText("打勾通过，打叉不行").map((item) => item.hint)).toEqual(
      expect.arrayContaining(["check", "cross"]),
    );
    expect(conceptsFromText("公共汽车到了学校").map((item) => item.hint)).toEqual(["bus", "school"]);
  });
});
