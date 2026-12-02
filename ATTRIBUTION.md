# 素材与许可

播放用的图都在 `src/assets/library.ts`。项目 JSON 只保存已经选中的路径和颜色，没有数据库，也没有在线素材服务。

## 原创简笔

库里的路径是为本项目画的，可以随这个仓库使用和修改。

其中包括后来补上的交通、建筑、书和日常物品，以及绿色的打勾、红色的打叉。这些笔画沿用原来的简笔：少而完整的路径，描边出现，不是填色图片。

没有从 VideoScribe、Sparkol 或别的商业白板素材库里抓取、临摹图标。

纸纹是绘制时按纸张预设现算的纤维，不是一张外部纹理图。默认纸是糙纸（`#e3cfaa`），另外有宣纸、牛皮纸、浅灰和米白。

## 字体

用户显式放上画面的文字可以用马善政毛笔楷书，SIL Open Font License 1.1，通过依赖 `@fontsource/ma-shan-zheng` 引入。流水线不会自动在纸上写标题。界面和底部字幕用系统里的中文黑体。

## 示例文章里的引用图

`examples/article-assets/那张图.jpg` 是公众号文章《一百个网约车司机九十九个说不挣钱，为啥还天天出车》里的一张字卡，只给 `examples/跑车大喇叭-不挣钱.json` 使用。同一份像素也嵌在这个项目的 `imageSrc` 里。它不是素材库里的笔画，播放时飞入，不会被描出来。

## 看过、但没有导入的图标

下面这些有比较清楚的许可，或者站点自己这么声称。笔触对不上这块白板，或者源文件和许可对不上，所以没有收进库里，日常名词改由上面的原创简笔来画。

- [Lucide](https://github.com/lucide-icons/lucide)（ISC）、[Tabler Icons](https://github.com/tabler/tabler-icons)（MIT）、Heroicons（MIT）、Phosphor（MIT）：几何界面线标，不是手绘白板。
- [sketchyicons](https://github.com/Fantomiald/sketchyicons)：代码是 MIT，几何来自 Lucide（ISC），只是在界面图标上加了抖动。
- [Oreo Doodle Icons](https://github.com/oreo-design/doodle-icons) 免费的大约 200 个（MIT，Copyright (c) 2026 Nicole Tang）：是可以描边的手绘线，但每条线都是很密的抖动曲线，和本库几笔完成的简笔放在一起不是同一支笔。付费的 Pro 集没有采用。
- [Game Icons](https://game-icons.net/)（CC BY 3.0）：实心剪影，不能按笔画描出来。
- Kenney（CC0）：以填色和像素图为主。
- unDraw、Open Doodles：填色插画，不是笔划路径。
- Sketchie 网站写着图标是 MIT，但没有找到带 LICENSE 的公开源文件，未采用。
- doo-iconik 仓库里的 LICENSE 是空的，未采用。
- Freepik、Storyset、Flaticon：没有 CC0、MIT、SIL OFL 这一类可以随意修改的许可。
