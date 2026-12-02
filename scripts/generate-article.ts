import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ARTICLE_SCRIPT, ARTICLE_SOURCE, ARTICLE_TITLE } from "../src/core/article.ts";
import { runPipeline } from "../src/core/orchestrator.ts";
import { applySpeechCues } from "../src/core/timing.ts";

const image = readFileSync(new URL("../examples/article-assets/那张图.jpg", import.meta.url));
const project = await runPipeline(ARTICLE_SCRIPT, {
  llm: null,
  seed: 1,
  title: ARTICLE_TITLE,
  source: ARTICLE_SOURCE,
  images: [
    {
      src: `data:image/jpeg;base64,${image.toString("base64")}`,
      name: "那张图",
      phrase: "那张图",
      reveal: "fly",
      cue: "after",
      width: 720,
      height: 305,
    },
  ],
});

const work = mkdtempSync(join(tmpdir(), "inkboard-voice-"));
const clausePath = join(work, "clauses.json");
const timingPath = join(work, "timing.json");
const audioPath = new URL("../examples/跑车大喇叭-不挣钱.mp3", import.meta.url);
writeFileSync(
  clausePath,
  JSON.stringify({
    clauses: project.beats.map((beat, index) => ({
      text: beat.text,
      paragraphBreakAfter: project.beats[index + 1]?.cameraGroupId !== beat.cameraGroupId,
    })),
  }),
);
execFileSync(
  "python3",
  [fileURLToPath(new URL("./speak_preview.py", import.meta.url)), clausePath, work, fileURLToPath(audioPath), timingPath],
  { stdio: "inherit" },
);

const timing = JSON.parse(readFileSync(timingPath, "utf8")) as {
  durationMs: number;
  cues: Array<{ startMs: number; endMs: number }>;
  voice: string;
  rate: string;
};
applySpeechCues(project.beats, project.cameraGroups, timing.cues);
const audio = readFileSync(audioPath);
project.narration = {
  src: `data:audio/mpeg;base64,${audio.toString("base64")}`,
  durationMs: timing.durationMs,
};
project.durationMs = timing.durationMs;
project.warnings = [`预览口播 ${timing.voice} ${timing.rate}，约 ${Math.round(timing.durationMs / 100) / 10} 秒。`];

const target = new URL("../examples/跑车大喇叭-不挣钱.json", import.meta.url);
writeFileSync(target, `${JSON.stringify(project, null, 2)}\n`);

console.log(`\n成片 ${project.durationMs} ms，${project.cameraGroups.length} 个场景，${project.beats.length} 条弹幕`);
for (const [sceneIndex, group] of project.cameraGroups.entries()) {
  console.log(`\n场景 ${sceneIndex + 1}`);
  for (const beatId of group.beatIds) {
    const beat = project.beats.find((item) => item.id === beatId);
    if (!beat) continue;
    const visuals = beat.elements.map((element) => `${element.name}/${element.reveal ?? "draw"}`).join("、") || "只出字幕";
    console.log(`- ${beat.drawStartMs}–${beat.drawEndMs} ${beat.text} [${visuals}]`);
  }
}
