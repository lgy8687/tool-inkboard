# 墨板 tool-inkboard

把一段中文文案排成白板分镜：每拍已经选定矢量元素，画布只按项目文档逐笔描出来，并可导出 16:9 的 MP4。

这是自用的本地编辑器。素材是本仓库里的原创简笔，加上几何占位。马善政毛笔楷书（SIL OFL）用来写画面上的短词。纸张、图标许可和没有导入的素材集写在 [ATTRIBUTION.md](ATTRIBUTION.md)。

在线打开 [https://lgy8687.github.io/tool-inkboard/](https://lgy8687.github.io/tool-inkboard/)。推送到 `main` 后，GitHub Actions 会构建并发布到这个地址。

## 运行

```bash
npm install
npm run dev
```

浏览器打开 [http://127.0.0.1:4317](http://127.0.0.1:4317)。第一次会用内置示例文案生成项目并自动播放。若系统开启了「减少动态效果」，则停在第一帧，按「播放整片」。

其他命令：

```bash
npm test
npm run build
npm run preview
```

生产构建的 `base` 是 `/tool-inkboard/`，和 GitHub Pages 项目站点一致。预览请打开 [http://127.0.0.1:4317/tool-inkboard/](http://127.0.0.1:4317/tool-inkboard/)。构建会把 `index.html` 复制为 `404.html`，这样在 Pages 上刷新子路径时仍会打开应用。

## 编辑器

左边是节拍，点一行只看这一拍的元素，并把镜头停在这一拍画完的位置。「播放本拍」会把这一拍的笔画重放一遍。

中间是纸色画布。播放条上的「纸」可以换成糙纸、宣纸、牛皮纸、浅灰或米白。默认是糙纸，选择写在项目 JSON 的 `paper` 和 `paperId` 里，播放和导出都用它。暂停时可以拖动选中拍里的元素。右边可以换成素材库里的另一项，或改大小。「重新排版」会按当前元素重新摆这一镜，手动拖过的位置会被覆盖。

「项目 JSON」下载的就是播放和导出使用的那份文档。「打开 JSON」可以把它再读回来。

## 模型（可选）

不配置密钥时，切句、挑图、排版、计时都在本地完成，结果可复现。

若要让模型帮忙挑素材，复制 `.env.example` 为 `.env.local`，或在界面「模型」里填写。密钥不要提交。界面里保存的值在本机 `localStorage`，会盖过环境变量。

DeepSeek：

```bash
VITE_LLM_BASE_URL=https://api.deepseek.com
VITE_LLM_MODEL=deepseek-chat
VITE_LLM_API_KEY=
VITE_LLM_DISABLE_THINKING=false
```

LongCat 的短调用必须关闭思考，否则 `content` 可能是空的。地址要带 `/openai/v1`：

```bash
VITE_LLM_BASE_URL=https://api.longcat.chat/openai/v1
VITE_LLM_MODEL=LongCat-2.5
VITE_LLM_API_KEY=
VITE_LLM_DISABLE_THINKING=true
```

模型只返回每拍用哪些素材。句子边界以本地切分为准。素材仍来自本地库；对不上就用圆、方、三角或菱形。接口失败时自动退回本地规则。

## 导出

「导出 MP4」在 Chrome / Edge 里用 WebCodecs 写文件：H.264，静音 AAC（48 kHz 立体声），默认 1920×1080、每秒 30 帧，约 1.7 Mbps。台词烧在画面下方。720p 用来把文件再压小一点。

若浏览器不能现场编码 AAC，导出会改用一段预先生成的静音 AAC 帧，文件里仍然有音轨。需要重做音轨时：

```bash
ffmpeg -y -i input.mp4 -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=48000 -c:v copy -c:a aac -shortest -movflags +faststart output.mp4
```

## 文档

架构、项目 JSON、转场和以后要做的事写在 [docs/DESIGN.md](docs/DESIGN.md)。
