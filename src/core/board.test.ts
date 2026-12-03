import { describe, expect, it } from "vitest";
import { cameraAt } from "./timing.ts";
import { addStroke, addBoardText, createManualBoard, setUniformDrawDuration, deleteElement, duplicateElement, updateManualTimeline } from "./project.ts";

describe("自由白板时间线", () => {
  it("连续添加素材不会累积每个素材的绘制时长，并能统一修正旧工程", () => {
    let project = createManualBoard();
    for (let index = 0; index < 15; index += 1) project = addStroke(project, "board", "person");
    expect(project.beats[0]!.elements.map((element) => element.drawEndMs - element.drawStartMs)).toEqual(Array(15).fill(2000));
    project.beats[0]!.elements[0]!.drawEndMs += 3000000;
    project = setUniformDrawDuration(project, 2000);
    expect(project.beats[0]!.elements.map((element) => element.drawEndMs - element.drawStartMs)).toEqual(Array(15).fill(2000));
    expect(project.durationMs).toBeLessThan(40000);
  });
  it("在元素开始绘制前移动到指定镜头", () => {
    const project = addBoardText(createManualBoard(), "汽车");
    const element = project.beats[0]!.elements[0]!;
    element.camera = { cx: 950, cy: 337.5, viewWidth: 600 };
    expect(cameraAt(project, 0).cx).toBe(600);
    expect(cameraAt(project, element.drawStartMs).cx).toBe(950);
    expect(cameraAt(project, element.drawStartMs - 150).cx).toBeGreaterThan(600);
  });

  it("保持顺序、时长和工程总时长一致", () => {
    let project = addBoardText(createManualBoard(), "汽车");
    project = addBoardText(project, "司机");
    const [first, second] = project.beats[0]!.elements;
    expect(first && second).toBeTruthy();
    project = updateManualTimeline(project, second!.id, { move: -1, duration: 3400 });
    const elements = project.beats[0]!.elements;
    expect(elements[0]!.id).toBe(second!.id);
    expect(elements[0]!.drawEndMs - elements[0]!.drawStartMs).toBe(3400);
    expect(elements[1]!.drawStartMs).toBeGreaterThan(elements[0]!.drawEndMs);
    project = duplicateElement(project, "board", second!.id, "copy");
    expect(project.beats[0]!.elements.map((element) => element.id)).toContain("copy");
    project = deleteElement(project, "board", second!.id);
    expect(project.beats[0]!.elements[0]!.drawStartMs).toBe(420);
    expect(project.durationMs).toBeGreaterThan(project.beats[0]!.elements.at(-1)!.drawEndMs);
  });
});
