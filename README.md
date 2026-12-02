# 墨板 tool-inkboard

把一段中文原文排成连续的白板壁画：底部弹幕按一口气换行，同一段停在同一个镜头里，笔画由一支笔描出来，引用图片飞入或淡入。成片可以导出 16:9 的 MP4。预览项目可以带口播。

这是自用的本地编辑器。笔画有两部分：本仓库里的原创简笔，以及从 Lucide 轮廓转来的日常笔画（ISC，其中 Feather 那一部分是 MIT）。文章附图只属于对应的示例项目，不是素材库里的笔画。用户显式放上画面的字可以用马善政毛笔楷书（SIL OFL）。纸张、图标许可写在 [ATTRIBUTION.md](ATTRIBUTION.md)。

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

左边是原文、场景和一条条短弹幕。点一条只看它的元素，并把镜头停在这条结束的位置。「播放这句」会把这一条重放一遍。没有配图的弹幕只出字幕。左上角的「素材」会从画布左边滑出素材面板，纸还留在右边。面板可以拖右缘改宽度。里面能搜索、按中文分类看缩略图，点一下或拖到纸上，就把这一笔加到当前这句。面板不会因此关上，上次的搜索、分类和滚动位置还在。同一块面板里也可以「插入图片」。

中间是纸色画布。播放条上的「纸」可以换成糙纸、宣纸、牛皮纸、浅灰或米白。默认是糙纸，选择写在项目 JSON 的 `paper` 和 `paperId` 里，播放和导出都用这块平色，纸上没有条纹。暂停时可以拖动纸面查看整幅壁画，滚轮缩放；点在元素上仍然是拖动这一笔。也可以删除或复制。换场景时会有一只手把壁画推开，推完就离开。复制留在同一句，锚点和出现时间不变，只在纸上错开一点。Delete 删除，Ctrl 或 ⌘ 的 C、V 复制粘贴。右边检查器用来删除、复制或调整已经放上的元素，也可以「插入图片」挂到这一句的某几个原字上。要换一笔，先删掉，再从左边的素材加上。「重新排版」会按构图重新摆这一镜，手动拖过的位置会被覆盖。

「项目 JSON」下载的就是播放和导出使用的那份文档。「打开 JSON」可以把它再读回来。`examples/跑车大喇叭-不挣钱.json` 是大约 30 秒的口播预览，只收到「那张图」这一段，纸张是糙纸，原文没有改字。声音在同目录的 mp3 里，也嵌在项目里。

## 模型（可选）

不配置密钥时，断句、分镜、构图、计时都在本地完成，结果可复现。原文不会被改写。

若要让模型建议场景边界、以及把现有素材挂到哪一句原文上，复制 `.env.example` 为 `.env.local`，或在界面「模型」里填写。模型不能改句子。密钥不要提交。界面里保存的值在本机 `localStorage`，会盖过环境变量。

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

模型只建议哪些连续的原句共用一个镜头，以及把哪个已有素材挂到哪几个原字上。对不上的短语会丢掉。接口失败或句序不对时，自动退回本地规则。引用图片由项目自己带入，不会被当成笔画描出来。

## 导出

「导出 MP4」在 Chrome / Edge 里用 WebCodecs 写文件：H.264，默认 1920×1080、每秒 30 帧，约 1.7 Mbps。项目里有口播就把这段声音写进 AAC，否则是静音 AAC。字幕按短句烧在画面下方。720p 用来把文件再压小一点。

若浏览器不能现场编码 AAC，导出会改用一段预先生成的静音 AAC 帧，文件里仍然有音轨。需要重做音轨时：

```bash
ffmpeg -y -i input.mp4 -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=48000 -c:v copy -c:a aac -shortest -movflags +faststart output.mp4
```

## 文档

架构、项目 JSON、转场和以后要做的事写在 [docs/DESIGN.md](docs/DESIGN.md)。
