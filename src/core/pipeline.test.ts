import { describe, expect, it } from "vitest";
import savedProjectText from "../../examples/跑车大喇叭-不挣钱.json?raw";
import { LIBRARY, getAsset } from "../assets/library.ts";
import { ARTICLE_SCRIPT, ARTICLE_SOURCE, ARTICLE_TITLE } from "./article.ts";
import { captionsMatchScript, splitScript, splitSentences } from "./ingest.ts";
import { buildChatBody, chatCompletionsUrl, shouldDisableThinking } from "./llm.ts";
import { outputSize } from "./layout.ts";
import { isStrokeElement, penPhase } from "./pen.ts";
import { planFromModelOrLocal, scenesFromModel } from "./planner.ts";
import { runPipeline } from "./orchestrator.ts";
import { DEFAULT_PAPER_ID, INK_COLORS, PAPER_PRESETS, paperPreset, resolvePaper } from "./palette.ts";
import { DUPLICATE_NUDGE, addStroke, deleteElement, duplicateElement, insertImage, moveElement, pasteElement, replaceElement, setPaper } from "./project.ts";
import { SAMPLE_SCRIPT } from "./sample.ts";
import { applySpeechCues, cameraAt } from "./timing.ts";
import type { VectorElement } from "./types.ts";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("文案切成弹幕", () => {
  it("短分句收成一口气，空行仍是另一段", () => {
    expect(splitScript("先写下来，再去做。\n\n然后休息。")).toEqual(["先写下来，再去做。", "然后休息。"]);
  });

  it("逗号连成的长句拆成几条弹幕，不把整句一次放下", () => {
    expect(
      splitScript("每个月固定的还款摆在那里，普通上班的工资，很难填上这个窟窿，只能靠着跑车一点点凑钱还贷，被这份责任绑在路上。"),
    ).toEqual([
      "每个月固定的还款摆在那里，",
      "普通上班的工资，很难填上这个窟窿，",
      "只能靠着跑车一点点凑钱还贷，",
      "被这份责任绑在路上。",
    ]);
    expect(
      splitScript("一个网约车司机的一生，从刚入行眼里有光，到慢慢熬到身体不舒服，最后磨掉当初那股劲头。"),
    ).toEqual(["一个网约车司机的一生，", "从刚入行眼里有光，", "到慢慢熬到身体不舒服，", "最后磨掉当初那股劲头。"]);
  });
});

describe("本地流水线", () => {
  it("示例文案保持原文，字幕按句，同一段共用镜头", async () => {
    const project = await runPipeline(SAMPLE_SCRIPT, { llm: null });
    expect(project.generatedBy).toBe("mock");
    expect(project.script).toBe(SAMPLE_SCRIPT);
    expect(captionsMatchScript(project.script, project.beats)).toBe(true);
    expect(project.beats.length).toBeGreaterThan(5);
    expect(project.cameraGroups.length).toBeGreaterThan(1);
    expect(project.cameraGroups.some((group) => group.beatIds.length >= 2)).toBe(true);
    expect(project.beats.every((beat) => contentLength(beat.text) <= 18)).toBe(true);
    expect(project.beats.every((beat) => beat.elements.every((element) => element.kind !== "text"))).toBe(true);
    expect(project.beats.some((beat) => beat.elements.length === 0)).toBe(true);
    expect(project.beats.some((beat) => beat.elements.some((element) => element.reveal === "draw" && element.paths.length > 0))).toBe(true);

    let cursor = 0;
    for (const beat of project.beats) {
      expect(beat.drawStartMs).toBeGreaterThanOrEqual(beat.cameraStartMs);
      for (const element of beat.elements) {
        expect(element.drawEndMs).toBeGreaterThan(element.drawStartMs);
        if (element.anchor) {
          expect(project.script.slice(element.anchor.start, element.anchor.end)).toBe(element.anchor.phrase);
          expect(beat.text.includes(element.anchor.phrase)).toBe(true);
        }
      }
      cursor = Math.max(cursor, beat.drawEndMs);
    }
    expect(project.durationMs).toBeGreaterThan(cursor);
  });

  it("同一镜头里的两句之间不移动摄影机", async () => {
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

  it("换镜头时摄影机停在两帧之间，上一景还会露在边上", async () => {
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

    const previous = elementsInGroup(project, project.cameraGroups[0]?.id ?? "");
    const viewLeft = nextGroup.camera.cx - nextGroup.camera.viewWidth / 2;
    const viewRight = nextGroup.camera.cx + nextGroup.camera.viewWidth / 2;
    const viewHeight = nextGroup.camera.viewWidth * (project.aspect.h / project.aspect.w);
    const viewTop = nextGroup.camera.cy - viewHeight / 2;
    const viewBottom = nextGroup.camera.cy + viewHeight / 2;
    const peeked = previous.some(
      (element) =>
        element.x < viewRight &&
        element.x + element.width > viewLeft &&
        element.y < viewBottom &&
        element.y + element.height > viewTop,
    );
    expect(peeked).toBe(true);
  });

  it("同一场景里的元素不是从左到右排成一行", async () => {
    const project = await runPipeline(ARTICLE_SCRIPT, { llm: null, title: ARTICLE_TITLE });
    const composed = project.cameraGroups
      .map((group) => elementsInGroup(project, group.id))
      .find((elements) => elements.length >= 2);
    expect(composed).toBeTruthy();
    if (!composed) return;
    expect(isLeftToRightRow(composed)).toBe(false);
    const heights = composed.map((element) => element.height);
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(24);
  });

  it("替换和移动只改那一个元素", async () => {
    const project = await runPipeline(SAMPLE_SCRIPT, { llm: null });
    const beat = project.beats.find((item) => item.elements.some((element) => element.kind !== "text"));
    const element = beat?.elements.find((item) => item.kind !== "text");
    expect(beat && element).toBeTruthy();
    if (!beat || !element) return;
    const replaced = replaceElement(project, beat.id, element.id, "star");
    const next = replaced.beats.find((item) => item.id === beat.id)?.elements.find((item) => item.id === element.id);
    expect(next?.assetId).toBe("star");
    expect(next?.paths.length).toBeGreaterThan(0);
    const moved = moveElement(replaced, beat.id, element.id, 40, 80, true);
    const placed = moved.beats.find((item) => item.id === beat.id)?.elements.find((item) => item.id === element.id);
    expect(placed?.x).toBe(40);
    expect(placed?.y).toBe(80);
  });

  it("复制留在同一句，锚点和时间不动，删除只拿掉那一笔", async () => {
    const project = await runPipeline(SAMPLE_SCRIPT, { llm: null });
    const beat = project.beats.find((item) => item.elements.some((element) => element.anchor && element.paths.length > 0));
    const element = beat?.elements.find((item) => item.anchor && item.paths.length > 0);
    expect(beat && element?.anchor).toBeTruthy();
    if (!beat || !element?.anchor) return;
    expect(duplicateElement(project, beat.id, "不存在")).toBe(project);
    expect(deleteElement(project, beat.id, "不存在")).toBe(project);

    const next = duplicateElement(project, beat.id, element.id, "el_copy");
    const copiedBeat = next.beats.find((item) => item.id === beat.id);
    const original = copiedBeat?.elements.find((item) => item.id === element.id);
    const copy = copiedBeat?.elements.find((item) => item.id === "el_copy");
    expect(original && copy).toBeTruthy();
    if (!original || !copy) return;
    expect(copiedBeat?.elements.map((item) => item.id)[copiedBeat.elements.findIndex((item) => item.id === element.id) + 1]).toBe("el_copy");
    expect(copy.assetId).toBe(element.assetId);
    expect(copy.paths).toEqual(element.paths);
    expect(copy.paths).not.toBe(original.paths);
    expect(copy.anchor).toEqual(element.anchor);
    expect(copy.anchor).not.toBe(original.anchor);
    expect(copy.drawStartMs).toBe(element.drawStartMs);
    expect(copy.drawEndMs).toBe(element.drawEndMs);
    expect(copy.reveal).toBe(element.reveal);
    expect(copy.x).toBe(element.x + DUPLICATE_NUDGE);
    expect(copy.y).toBe(element.y + DUPLICATE_NUDGE);
    expect(original.x).toBe(element.x);
    expect(original.y).toBe(element.y);
    expect(next.script).toBe(project.script);
    expect(next.durationMs).toBe(project.durationMs);
    expect(next.cameraGroups).toEqual(project.cameraGroups);
    expect(next.beats.map((item) => item.text)).toEqual(project.beats.map((item) => item.text));
    expect(next.beats.map((item) => item.drawStartMs)).toEqual(project.beats.map((item) => item.drawStartMs));
    for (const other of project.beats) {
      if (other.id === beat.id) continue;
      expect(next.beats.find((item) => item.id === other.id)?.elements).toEqual(other.elements);
    }

    const again = duplicateElement(next, beat.id, element.id, "el_copy_2");
    const second = again.beats.find((item) => item.id === beat.id)?.elements.find((item) => item.id === "el_copy_2");
    expect(second?.x).toBe(element.x + DUPLICATE_NUDGE * 2);
    expect(second?.y).toBe(element.y + DUPLICATE_NUDGE * 2);
    expect(second?.anchor).toEqual(element.anchor);

    const snapshot = structuredClone(element);
    snapshot.name = "手抄的副本";
    const pasted = pasteElement(project, beat.id, snapshot, "el_pasted");
    const pastedElement = pasted.beats.find((item) => item.id === beat.id)?.elements.find((item) => item.id === "el_pasted");
    expect(pastedElement?.name).toBe("手抄的副本");
    expect(pastedElement?.x).toBe(element.x + DUPLICATE_NUDGE);
    expect(pastedElement?.anchor).toEqual(element.anchor);
    expect(pasted.beats.find((item) => item.id === beat.id)?.elements.find((item) => item.id === element.id)?.name).toBe(element.name);
    expect(pasteElement(project, "没有这句", snapshot, "el_lost")).toBe(project);

    const removed = deleteElement(next, beat.id, "el_copy");
    const after = removed.beats.find((item) => item.id === beat.id);
    expect(after?.elements.some((item) => item.id === "el_copy")).toBe(false);
    const kept = after?.elements.find((item) => item.id === element.id);
    expect(kept?.x).toBe(element.x);
    expect(kept?.drawStartMs).toBe(element.drawStartMs);
    expect(kept?.anchor).toEqual(element.anchor);
    expect(removed.script).toBe(project.script);
    expect(removed.durationMs).toBe(project.durationMs);
    expect(removed.cameraGroups).toEqual(project.cameraGroups);
    expect(deleteElement(removed, beat.id, "el_copy")).toBe(removed);
  });

  it("复制引用图仍是飞入或推入，笔不会去描它", async () => {
    const script = "提到50%的时候看这张图。";
    const project = await runPipeline(script, { llm: null });
    const beat = project.beats[0];
    expect(beat).toBeTruthy();
    if (!beat) return;
    const withImage = insertImage(project, beat.id, {
      src: TINY_PNG,
      phrase: "50%",
      reveal: "fly",
      width: 8,
      height: 8,
    });
    const image = withImage.beats[0]?.elements.find((element) => element.kind === "image");
    expect(image).toBeTruthy();
    if (!image) return;
    const next = duplicateElement(withImage, beat.id, image.id, "el_img_copy");
    const copy = next.beats[0]?.elements.find((element) => element.id === "el_img_copy");
    expect(copy?.kind).toBe("image");
    expect(copy?.reveal).toBe("fly");
    expect(copy?.paths).toEqual([]);
    expect(copy?.imageSrc).toBe(image.imageSrc);
    expect(copy?.anchor).toEqual(image.anchor);
    expect(copy?.drawStartMs).toBe(image.drawStartMs);
    expect(copy?.drawEndMs).toBe(image.drawEndMs);
    expect(copy && isStrokeElement(copy)).toBe(false);
    expect(next.script).toBe(script);
    expect(next.durationMs).toBe(withImage.durationMs);
    if (!copy) return;
    const during = penPhase(next, (copy.drawStartMs + copy.drawEndMs) / 2);
    expect(during.mode === "draw" && during.elementId === copy.id).toBe(false);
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
    expect(check?.reveal).toBe("draw");
    expect(cross?.reveal).toBe("draw");
    const beat = project.beats.find((item) => item.elements.some((element) => element.assetId === "check"));
    const element = beat?.elements.find((item) => item.assetId === "check");
    expect(beat && element).toBeTruthy();
    if (!beat || !element) return;
    const starred = replaceElement(project, beat.id, element.id, "star");
    expect(starred.beats.find((item) => item.id === beat.id)?.elements.find((item) => item.id === element.id)?.stroke).toBe(
      INK_COLORS.star,
    );
  });

  it("笔画播放时笔跟着走，画完抬起，换镜头时走向下一笔", async () => {
    const project = await runPipeline(SAMPLE_SCRIPT, { llm: null });
    const stroke = project.beats.flatMap((beat) => beat.elements).find((element) => element.reveal === "draw" && element.paths.length > 0);
    expect(stroke).toBeTruthy();
    if (!stroke) return;
    const drawing = penPhase(project, (stroke.drawStartMs + stroke.drawEndMs) / 2);
    expect(drawing.mode).toBe("draw");
    if (drawing.mode === "draw") expect(drawing.elementId).toBe(stroke.id);
    const lifted = penPhase(project, stroke.drawEndMs + 80);
    expect(lifted.mode).toBe("lift");

    const entrance = project.beats.find((beat, index) => {
      const previous = project.beats[index - 1];
      return previous && previous.cameraGroupId !== beat.cameraGroupId && beat.drawStartMs > beat.cameraStartMs;
    });
    expect(entrance).toBeTruthy();
    if (!entrance) return;
    const walking = penPhase(project, (entrance.cameraStartMs + entrance.drawStartMs) / 2);
    expect(walking.mode).toBe("walk");
  });
});

describe("文章原文", () => {
  it("不改字，字幕按句，那张图用非描边方式进入同一镜头", async () => {
    const project = await runPipeline(ARTICLE_SCRIPT, {
      llm: null,
      title: ARTICLE_TITLE,
      source: ARTICLE_SOURCE,
      images: [
        {
          src: TINY_PNG,
          name: "那张图",
          phrase: "那张图",
          reveal: "fly",
          cue: "after",
          width: 720,
          height: 305,
        },
      ],
    });
    expect(project.script).toBe(ARTICLE_SCRIPT);
    expect(project.script.includes("车贷")).toBe(false);
    expect(captionsMatchScript(project.script, project.beats)).toBe(true);
    expect(project.beats.every((beat) => contentLength(beat.text) <= 18)).toBe(true);
    expect(project.beats.map((beat) => beat.text)).toEqual(expect.arrayContaining([
      "一个网约车司机的一生，",
      "从刚入行眼里有光，",
      "到慢慢熬到身体不舒服，",
      "最后磨掉当初那股劲头。",
    ]));
    expect(project.beats.every((beat) => beat.elements.every((element) => element.kind !== "text"))).toBe(true);
    expect(project.paperId).toBe("rough");
    expect(project.title).toBe(ARTICLE_TITLE);

    const figureBeat = project.beats.find((beat) => beat.text.includes("那张图"));
    expect(figureBeat).toBeTruthy();
    const image = figureBeat?.elements.find((element) => element.kind === "image");
    expect(image?.reveal).toBe("fly");
    expect(image?.reveal).not.toBe("draw");
    expect(image?.paths).toEqual([]);
    expect(image?.anchor?.phrase).toBe("那张图");
    expect(image?.anchor?.cue).toBe("after");
    expect(image && figureBeat && image.drawStartMs).toBeGreaterThan(figureBeat?.drawStartMs ?? 0);

    const group = project.cameraGroups.find((item) => item.id === figureBeat?.cameraGroupId);
    expect(group && group.beatIds.length).toBeGreaterThan(1);
    const passage = (group?.beatIds ?? []).map((id) => project.beats.find((beat) => beat.id === id)?.text ?? "");
    expect(passage.some((text) => text.includes("眼里有光"))).toBe(true);
    expect(passage.every((text) => project.script.includes(text))).toBe(true);
    const opening = project.cameraGroups[0];
    expect(opening && opening.beatIds.length).toBeGreaterThan(1);
    expect(opening?.id).not.toBe(figureBeat?.cameraGroupId);
    const attached = project.beats.flatMap((beat) => beat.elements.map((element) => element.assetId));
    expect(attached).toContain("car");
    expect(attached).toContain("question");
    expect(figureBeat?.elements.filter((element) => element.kind !== "image")).toEqual([]);

    const duringImage = image ? penPhase(project, (image.drawStartMs + image.drawEndMs) / 2) : null;
    expect(duringImage?.mode === "draw" && duringImage.elementId === image?.id).toBe(false);
    if (figureBeat) {
      const previous = project.beats[figureBeat.index - 1];
      if (previous && previous.cameraGroupId !== figureBeat.cameraGroupId) {
        expect(penPhase(project, (figureBeat.cameraStartMs + figureBeat.drawStartMs) / 2).mode).toBe("hidden");
      }
    }
  });

  it("编辑器插入的图片按原文挂上，并且不是描边", async () => {
    const script = "提到50%的时候看这张图。";
    const project = await runPipeline(script, { llm: null });
    const beat = project.beats[0];
    expect(beat).toBeTruthy();
    if (!beat) return;
    expect(insertImage(project, beat.id, { src: TINY_PNG, phrase: "没有这句" })).toBe(project);
    const next = insertImage(project, beat.id, {
      src: TINY_PNG,
      phrase: "50%",
      reveal: "push",
      width: 8,
      height: 8,
    });
    expect(next.script).toBe(script);
    const image = next.beats[0]?.elements.find((element) => element.kind === "image");
    expect(image?.reveal).toBe("push");
    expect(image?.paths).toEqual([]);
    expect(image?.anchor?.phrase).toBe("50%");
    expect(image?.anchor?.cue).toBe("after");
    expect(next.cameraGroups).toHaveLength(project.cameraGroups.length);
  });
});

describe("模型不能改写原文", () => {
  it("短语对不上、标题类素材会被丢掉，句序错了就退回本地", () => {
    const sentences = splitSentences("先打勾。再打叉。");
    const scenes = scenesFromModel(sentences, {
      title: "改写后的标题",
      scenes: [
        {
          sentences: [0, 1],
          text: "改写了的句子",
          visuals: [
            { sentence: 0, phrase: "打勾", cue: "after", hint: "check", label: "改写了" },
            { sentence: 1, phrase: "不存在的词", hint: "cross" },
            { sentence: 1, phrase: "打叉", hint: "label" },
            { sentence: 1, phrase: "打叉", hint: "cross", cue: "at" },
          ],
        },
      ],
    });
    expect(JSON.stringify(scenes)).not.toContain("改写");
    expect(scenes[0]?.visuals.map((item) => item.assetId)).toEqual(["check", "cross"]);
    expect(scenes[0]?.visuals[1]?.cue).toBe("at");
    expect(scenes[0]?.sentenceIndexes).toEqual([0, 1]);

    const fallback = planFromModelOrLocal(sentences, { scenes: [{ sentences: [1, 0], visuals: [] }] });
    expect(fallback.generatedBy).toBe("mock");
    expect(fallback.scenes.flatMap((scene) => scene.sentenceIndexes)).toEqual([0, 1]);
  });
});

describe("纸色", () => {
  it("旧文档没有 paperId 时按颜色找回预设，手改的纸色仍然铺底", () => {
    expect(resolvePaper({ paper: "#f3ead7" }).id).toBe("cream");
    const edited = resolvePaper({ paper: "#112233", paperId: "gray" });
    expect(edited.id).toBe("gray");
    expect(edited.color).toBe("#112233");
    expect(paperPreset("gray")?.color).toBe("#d7d4ce");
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
  it("日常笔画够用，旧项目点过的 id 还在", () => {
    const pictorial = LIBRARY.filter((asset) => asset.kind !== "text");
    expect(pictorial.length).toBeGreaterThanOrEqual(300);
    for (const id of ["car", "question", "coin", "home", "mic"]) {
      expect(getAsset(id)?.paths.length).toBeGreaterThan(0);
    }
    for (const category of ["人物与家庭", "表情", "工作", "金钱", "交通与汽车", "住宅", "饮食", "时间", "通讯", "教育", "健康", "自然与天气", "城市与场所", "科技", "购物", "文件与合同", "箭头与符号"]) {
      expect(LIBRARY.some((asset) => asset.category === category)).toBe(true);
    }
  });

  it("别名能挂上新笔画，手动加进去也不改原文", async () => {
    const project = await runPipeline("出门前先拿上钱包。", { llm: null });
    expect(project.script).toBe("出门前先拿上钱包。");
    expect(project.beats.flatMap((beat) => beat.elements.map((element) => element.assetId))).toContain("lc-wallet");
    const beat = project.beats[0];
    expect(beat).toBeTruthy();
    if (!beat) return;
    const spoken = {
      ...project,
      narration: { src: "data:audio/mpeg;base64,QQ==", durationMs: project.durationMs },
    };
    const next = addStroke(spoken, beat.id, "lc-file-text", "el_added_contract");
    expect(next.script).toBe(project.script);
    expect(next.durationMs).toBe(project.durationMs);
    expect(next.cameraGroups).toHaveLength(project.cameraGroups.length);
    expect(next.beats[0]?.elements.some((element) => element.id === "el_added_contract" && element.assetId === "lc-file-text")).toBe(true);
  });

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
});

describe("口播时间", () => {
  it("同一段的短句共用镜头，画面跟着口播走", async () => {
    const project = await runPipeline(ARTICLE_SCRIPT, { llm: null });
    const cues = project.beats.map((_, index) => ({ startMs: 400 + index * 1800, endMs: 400 + index * 1800 + 1600 }));
    const end = applySpeechCues(project.beats, project.cameraGroups, cues);
    expect(end).toBe(cues[cues.length - 1]?.endMs);
    const grouped = project.cameraGroups.find((group) => group.beatIds.length > 1);
    const beats = (grouped?.beatIds ?? []).map((id) => project.beats.find((beat) => beat.id === id));
    expect(beats[0] && beats[1]).toBeTruthy();
    expect(beats[1]?.cameraStartMs).toBe(beats[1]?.drawStartMs);
    expect(project.durationMs).toBeGreaterThan(0);
  });
});

describe("示例项目", () => {
  it("仓库里的预览是大约 30 秒的口播，原文和那张图都在", () => {
    const saved = JSON.parse(savedProjectText) as {
      script: string;
      title: string;
      paperId: string;
      source: string;
      durationMs: number;
      narration?: { src: string; durationMs: number };
      beats: Array<{ text: string; cameraGroupId: string; drawStartMs: number; elements: Array<{ kind: string; reveal?: string; paths: string[]; imageSrc?: string; drawStartMs?: number; anchor?: { phrase: string } }> }>;
      cameraGroups: Array<{ id: string; beatIds: string[] }>;
    };
    expect(saved.script).toBe(ARTICLE_SCRIPT);
    expect(saved.title).toBe(ARTICLE_TITLE);
    expect(saved.paperId).toBe("rough");
    expect(saved.source).toBe(ARTICLE_SOURCE);
    expect(saved.durationMs).toBeGreaterThan(22_000);
    expect(saved.durationMs).toBeLessThan(42_000);
    expect(saved.narration?.src.startsWith("data:audio/mpeg;base64,")).toBe(true);
    expect(saved.narration?.durationMs).toBe(saved.durationMs);
    expect(saved.beats.map((beat) => beat.text)).toEqual(expect.arrayContaining([
      "一个网约车司机的一生，",
      "从刚入行眼里有光，",
      "最后磨掉当初那股劲头。",
    ]));
    expect(saved.beats.every((beat) => beat.elements.every((element) => element.kind !== "text"))).toBe(true);
    const imageBeat = saved.beats.find((beat) => beat.text.includes("那张图"));
    const image = imageBeat?.elements.find((element) => element.kind === "image");
    expect(image?.reveal).toBe("fly");
    expect(image?.paths).toEqual([]);
    expect(image?.anchor?.phrase).toBe("那张图");
    expect(image?.drawStartMs ?? 0).toBeGreaterThanOrEqual(imageBeat?.drawStartMs ?? 0);
    const bytes = decodeBase64(image?.imageSrc?.split(",")[1] ?? "");
    expect(bytes[0]).toBe(0xff);
    expect(bytes[1]).toBe(0xd8);
    const audio = decodeBase64(saved.narration?.src.split(",")[1] ?? "");
    const audioHeader = String.fromCharCode(audio[0] ?? 0, audio[1] ?? 0, audio[2] ?? 0);
    expect(audioHeader === "ID3" || audio[0] === 0xff).toBe(true);
    expect(audio.length).toBeGreaterThan(10_000);
    const figureGroup = saved.cameraGroups.find((group) => group.id === imageBeat?.cameraGroupId);
    expect(figureGroup && figureGroup.beatIds.length).toBeGreaterThan(1);
  });
});

function decodeBase64(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function contentLength(text: string): number {
  let count = 0;
  for (const char of text) {
    if (/[\s，、；;。！？!?：:（）()「」『』“”‘’…—-]/u.test(char)) continue;
    count += 1;
  }
  return count;
}

function elementsInGroup(project: Awaited<ReturnType<typeof runPipeline>>, groupId: string): VectorElement[] {
  const group = project.cameraGroups.find((item) => item.id === groupId);
  if (!group) return [];
  return group.beatIds.flatMap((beatId) => project.beats.find((beat) => beat.id === beatId)?.elements ?? []);
}

function isLeftToRightRow(elements: VectorElement[]): boolean {
  const centers = elements.map((element) => ({
    x: element.x + element.width / 2,
    y: element.y + element.height / 2,
    height: element.height,
  }));
  const ys = centers.map((center) => center.y);
  const spread = Math.max(...ys) - Math.min(...ys);
  const avgH = centers.reduce((total, center) => total + center.height, 0) / centers.length;
  if (spread > avgH * 0.45) return false;
  const sorted = [...elements].sort((a, b) => a.x - b.x);
  const gaps: number[] = [];
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = sorted[index - 1];
    const current = sorted[index];
    if (!previous || !current) continue;
    gaps.push(current.x - (previous.x + previous.width));
  }
  if (gaps.length === 0) return false;
  return Math.max(...gaps) - Math.min(...gaps) < 24;
}
