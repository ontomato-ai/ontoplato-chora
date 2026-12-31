# 地理 Chora 组件图册

输入为 UTF-8 文案和已有的组件截图。文案每行使用 `|` 分隔，无表头，依次填写组件标识、标题、简介、所需数据、操作与核对、提问示例、使用限制，最后可附来源说明。每个组件使用独立的截图，文件名为 `<组件标识>.png`，页序以文案为准。

从仓库根目录运行。生成需要 Node.js、Playwright 和本机 Chrome。沿用其他核验工具的 `PLAYWRIGHT_MODULE` 环境变量，可指定已有 Playwright 模块的绝对路径。核验需要 Node.js 和 Poppler 的 `pdftotext`、`pdfimages`，可以独立运行，无需启动 Chrome。

```bash
node chora/evaluation/atlas/build.mjs /path/to/cards /path/to/screens /path/to/new-output '地理 Chora 组件图册'
node chora/evaluation/atlas/check.mjs /path/to/cards /path/to/screens /path/to/new-output/atlas.pdf
```

生成输出为内嵌截图的 `atlas.html`、`atlas.pdf` 和 `index.md`。输出目录须是父目录下尚未创建的新目录。分册时按章节拆分文案，分别生成。核验时可以传入完整文案和按顺序排列的多份 PDF。

核验会比较页数、每页组件标识和各段文案，确认每页恰有一张主截图且尺寸与源图一致，并检查输入截图是否重复。截图内容与组件是否匹配仍需人工核对。截图、文案样本和生成文件可以放在仓库外。
