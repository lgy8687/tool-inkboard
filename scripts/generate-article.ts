import { readFileSync, writeFileSync } from "node:fs";
import { ARTICLE_SCRIPT, ARTICLE_SOURCE, ARTICLE_TITLE } from "../src/core/article.ts";
import { runPipeline } from "../src/core/orchestrator.ts";

const bytes = readFileSync(new URL("../examples/article-assets/那张图.jpg", import.meta.url));
const project = await runPipeline(ARTICLE_SCRIPT, {
  llm: null,
  seed: 1,
  title: ARTICLE_TITLE,
  source: ARTICLE_SOURCE,
  images: [
    {
      src: `data:image/jpeg;base64,${bytes.toString("base64")}`,
      name: "那张图",
      phrase: "那张图",
      reveal: "fly",
      cue: "after",
      width: 720,
      height: 305,
    },
  ],
});

const target = new URL("../examples/跑车大喇叭-不挣钱.json", import.meta.url);
writeFileSync(target, `${JSON.stringify(project, null, 2)}\n`);

for (const [sceneIndex, group] of project.cameraGroups.entries()) {
  console.log(`\n场景 ${sceneIndex + 1}`);
  for (const beatId of group.beatIds) {
    const beat = project.beats.find((item) => item.id === beatId);
    if (!beat) continue;
    console.log(`- ${beat.text}`);
    for (const element of beat.elements) {
      const when = element.anchor ? `${element.anchor.cue === "at" ? "时" : "之后"}「${element.anchor.phrase}」` : "";
      console.log(`  ${element.kind} ${element.name} ${element.reveal ?? "draw"} ${when}`);
    }
  }
}
