import { describe, expect, it } from "vitest";
import { runPipeline } from "./orchestrator.ts";
import { estimateParagraphRanges, groupBeats, paragraphRange, setParagraphElementTiming, setParagraphRange } from "./paragraph.ts";
import { addStroke } from "./project.ts";

describe("段落和口播", () => {
  it("一整段文案的多幅画面留在同一组", async () => {
    const text = "出来混，最重要的是什么？是出来！你完全可以走出家门，去充电站找排队的司机们聊聊，或者自己下个单、打打特惠车。下车顺手五星好评点满，再加点打赏。";
    const project = await runPipeline(text);
    expect(project.cameraGroups).toHaveLength(1);
    const elements = groupBeats(project, project.cameraGroups[0]!).flatMap((beat) => beat.elements);
    expect(elements.length).toBeGreaterThanOrEqual(4);
    expect(elements.every((element) => element.anchor && text.includes(element.anchor.phrase))).toBe(true);
  });

  it("每段共用一个画面组，估算口播区间并可调整，原文和画面保持", async () => {
    const original = await runPipeline("出门跑车，司机走在路上。\n\n租车合同，租金是一个窟窿。");
    expect(original.cameraGroups).toHaveLength(2);
    original.narration = { src: "data:audio/mpeg;base64,AA==", durationMs: 20000 };
    let project = estimateParagraphRanges(original);
    const [first, second] = project.cameraGroups;
    expect(first?.audioRange?.startMs).toBe(0);
    expect(second?.audioRange?.endMs).toBe(20000);
    expect(first?.audioRange?.endMs).toBe(second?.audioRange?.startMs);
    const before = groupBeats(project, first!);
    const count = before.reduce((sum, beat) => sum + beat.elements.length, 0);
    const next = setParagraphRange(project, first!.id, 200, first!.audioRange!.endMs - 200);
    expect(paragraphRange(next, next.cameraGroups[0]!)).toEqual({ start: 200, end: first!.audioRange!.endMs - 200 });
    expect(next.script).toBe(original.script);
    expect(groupBeats(next, next.cameraGroups[0]!).reduce((sum, beat) => sum + beat.elements.length, 0)).toBe(count);
    expect(() => setParagraphRange(next, first!.id, 0, 21000)).toThrow();
    const priorRange = paragraphRange(next, next.cameraGroups[0]!);
    project = addStroke(next, next.cameraGroups[0]!.beatIds[0]!, "person");
    expect(paragraphRange(project, project.cameraGroups[0]!)).toEqual(priorRange);
    const newElement = project.beats.find((beat) => beat.id === project.cameraGroups[0]!.beatIds[0])!.elements.at(-1)!;
    const adjusted = setParagraphElementTiming(project, project.cameraGroups[0]!.id, newElement.id, priorRange.start + 200, 800);
    const result = groupBeats(adjusted, adjusted.cameraGroups[0]!).flatMap((beat) => beat.elements).find((element) => element.id === newElement.id)!;
    expect(result.drawStartMs).toBe(priorRange.start + 200);
    expect(result.drawEndMs - result.drawStartMs).toBe(800);
    expect(() => setParagraphElementTiming(adjusted, adjusted.cameraGroups[0]!.id, newElement.id, priorRange.end, 800)).toThrow();
  });
});
