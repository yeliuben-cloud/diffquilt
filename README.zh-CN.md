# DiffQuilt

**把 Git 改动变成一张可以勾选的审查地图。** 先看哪个目录改动多，再给文件写备注、勾选进度，最后把清单贴到拉取请求里。下载一个 HTML 文件就能离线使用。

[下载 DiffQuilt.html](https://github.com/yeliuben-cloud/diffquilt/releases/latest/download/DiffQuilt.html) · [下载可编辑白板示例](https://github.com/yeliuben-cloud/diffquilt/releases/latest/download/Checkout.excalidraw) · [English](README.md)

![结账流程改版的示例地图，5 个目录里共有 11 个文件，已审查 4 个](preview.svg)

## 快速上手

1. 下载 **DiffQuilt.html**，双击文件，用现代浏览器打开。内置示例展示了一次虚构的结账流程改版。点任意色块查看完整文件名，改名的文件还会显示原路径。
2. 在要审查的 Git 仓库中运行下面一条命令，把生成的 `work.diff` 拖进网页。也可以直接粘贴 `git diff` 的输出。

```sh
git diff --no-color --output=work.diff HEAD
```

3. 点击地图下方的目录名，只看该目录。选中色块后按 **空格** 切换审查状态，按 **N** 写备注。右侧清单可以按路径、进度或备注筛选，搜索也能匹配改名前的路径。
4. 关闭标签页前选 **导出 → 审查文件**。下次打开下载的 `.quilt.json` 文件即可恢复进度。要在拉取请求里交接，选 **Markdown 清单**。

上面的命令包含已跟踪文件中已暂存和未暂存的变更。只看暂存区或比较分支时，可以分别使用以下命令。第二条里的 `main` 请换成你的目标分支。

```sh
git diff --cached --no-color --output=staged.diff
git diff --no-color --output=branch.diff main...HEAD
```

原始补丁可能含有源码和密钥，请妥善保管，避免误提交到仓库。

## 把剩下的工作交给下一位审查者

下载[示例审查文件](examples/checkout.quilt.json)，拖进离线页面。11 个文件中有 4 个已审查。选择待审查状态，点击 **导出 → 筛选结果副本**，得到包含全部 7 个待审查文件的独立副本。未启用隐藏时，标题、路径和备注都会保留。**审查文件** 始终保存整个看板。副本不会自动同步或合并，请另存完整版本。

[逐步练习](docs/REVIEW-WORKFLOW.zh-CN.md) · [版本记录](CHANGELOG.md)

## 按目录寻找剩余工作

把[示例审查文件](examples/checkout.quilt.json)拖进网页，在进度数字旁点击 **按目录**，或通过 **导出 → 目录审查进度** 打开汇总。[示例报告](examples/checkout-coverage.md)显示还剩 7 个文件，含 68 行待审文本改动和 1 个二进制文件。其中 `api` 目录有 3 个文件、34 行待审。

- 分组层级为 1 时按顶层目录分组。设为 2 后，`web/checkout` 和 `web/styles` 分开显示。选择 **完整路径** 可按文件直属目录分组，根目录显示为 `./`。
- 点击未隐藏的目录可以缩小审查范围。汇总覆盖全部符合条件的页面，不受色块大小影响。用 **清除筛选** 回到完整看板。
- 每个文件只计入当前路径所在的一组。待审行数是未审文本文件的新增与删除行数之和，二进制文件单独统计。只改名的文件即使没有行数变化也可能需要审查。
- Markdown 和 JSON 汇总省略标题、文件名、历史路径和备注。启用 **隐藏目录名称** 时，先按完整看板分配组号再筛选。相同看板和层级下编号固定，变更看板或层级时可能重新编号。汇总中的数量仍然可见。

```sh
node cli.cjs --format coverage examples/checkout.quilt.json
node cli.cjs --format coverage-json --depth 2 --mask --only pending examples/checkout.quilt.json
node cli.cjs --folder web/checkout --format json examples/checkout.quilt.json > checkout-only.quilt.json
```

`--depth` 仅用于两种目录报告，接受 1 至 8 或 `full`。目录汇总无法作为审查文件重新载入。`--folder` 支持所有导出格式，接受区分大小写、不带末尾斜杠的相对目录名，包含整个子树。用 `.` 单独选择根目录文件。先筛选再分页，局部报告会标注 **Filtered selection**。

## 把待审文件分给多人

打开[结账示例](examples/checkout.quilt.json)，在 **导出 → 拆分待审文件** 中把批次数设为 3。全部筛选页中的 7 个待审文件会分成[三份清单](examples/checkout-batches.md)，权重分别为 **24、23、22**。可导出全部批次或只导出一组。未隐藏路径时，点选一组即可将它固定在队列中。勾选文件仍会更新整张看板。点击 **清除筛选** 返回整板。

```sh
node cli.cjs --format batches --batches 3 examples/checkout.quilt.json
node cli.cjs --format batches-json --batches 3 --batch 2 --mask examples/checkout.quilt.json
```

每行增删算 1 个单位。二进制文件和零行改动的文件各算 1。先处理权重大的文件，每次放到当前总权重最小的一组。权重相同时依次优先选文件较少、编号较小的组。相同权重的文件按原始顺序处理。行数只能粗略估算工作量，复杂逻辑或素材请另行判断。

- 批次数可设为 1 至 32，默认 2。空批次自动省略。`--batch N` 只导出第 N 批明细，JSON 的 `count` 仍表示整次分组的实际批次数。文件 `number` 是从 1 开始的整板行号。
- 可用 `--folder` 和 `--only noted` 先缩小范围。已审文件始终排除。批次仅临时固定，重新分组会按剩余文件计算。需要分给多个人时，在修改状态之前先保存分配结果。
- 批次报告会去掉旧路径、备注和标题。勾选 **隐藏路径** 或传入 `--mask`，当前路径会替换为整板代号。计数、分组和行号仍然可见。批次 JSON 用于交接，恢复看板请保存 `.quilt.json`。

## 将分组审查结果合回原看板

打开[完整看板](examples/checkout.quilt.json)，点 **合并审查** 选择[回传文件](examples/returned.quilt.json)。核对补丁版本并查看预览。示例中两项可以标为已审，一项会增加备注。`api/routes/orders.ts` 的两份备注冲突。勾选跳过冲突后应用，原备注和该行状态保持不变，审查进度从 4/11 变为 6/11。再选 **导出 → 审查文件** 保存完整副本。

```sh
node cli.cjs --merge examples/returned.quilt.json --format merge-report examples/checkout.quilt.json
node cli.cjs --merge examples/returned.quilt.json --skip-conflicts --format json examples/checkout.quilt.json > updated.quilt.json
```

请使用同一版补丁导出的**未隐藏路径**的筛选结果副本。分组报告只用于分配工作。`.quilt.json` 没有代码正文，不同代码可能具有相同统计信息，请另行核对实际提交和差异选项。即使开着筛选，合并也会检查整张本地看板。

- 精确匹配唯一且区分大小写的路径，核对变更类型、原路径、二进制标记、增删行数和差异块数。未知路径、重复路径、工具生成的别名和变更信息不符均视为冲突。
- 只新增已审标记，空备注才会填入内容。已有备注与回传的非空备注不同时，整行保留。重复导入不会再次计数。
- 预览报告只含从 1 开始的行号、结果和原因，不含标题、路径或备注正文。JSON 输出包含完整看板。默认遇到任何冲突就停止输出看板，也可明确跳过冲突行。请另存为新文件，每份输入和输出上限均为 8 MiB。

## 上次保存后审查进度有什么变化

先打开[当前看板](examples/checkout.quilt.json)，点**导出 → 对比审查进度 → 选择早期看板**，载入[早期看板](examples/earlier.quilt.json)。已审数量从 3 增至 4，其中 2 项新完成，1 项重新打开。还有新增、修改、清除备注各 1 项。[查看匿名报告](examples/progress.md)。

```sh
node cli.cjs --since examples/earlier.quilt.json --format progress examples/checkout.quilt.json
node cli.cjs --since examples/earlier.quilt.json --format progress-json examples/checkout.quilt.json
```

- 请选择两份未隐藏名称的完整看板。对比覆盖全部行，忽略当前筛选，保留原看板。页面可以在本机显示路径。Markdown 和 JSON 导出均省略标题、路径和备注正文。行号与计数仍可能透露工作信息。
- 只比较路径唯一、大小写完全匹配且变更信息相同的行。顺序变化不影响匹配。仅在一份看板出现的文件单列为范围变化，变更信息不同的行单独计数，均不计入新完成。存在重复路径或已识别的匿名路径时停止对比。
- 同一行可以同时改变勾选状态和备注。两份看板的行号各自从 1 开始，先按当前顺序列出变化，再列出已移出范围的文件。请另外核对实际提交和差异选项，元数据相同无法证明代码相同。

## 怎么读地图

相同色系表示相同的顶层目录。默认按当前页每个文件的新增和删除行数之和计算权重。为了能点到小改动和二进制文件，权重限制在本页平均值的 0.45 至 3 倍之间。要逐个清点文件，可以切换到 **等面积**。清单显示准确行数，顶部统计覆盖整个看板。改动量不能代表风险，审查时还需要阅读原始代码。

| 格式 | 范围 | 包含的内容 |
| --- | --- | --- |
| Excalidraw | 当前页 | 每个色块是一组可编辑的形状和文字，方便在白板上移动和批注 |
| SVG 或 PNG | 当前页 | 矢量图或 2800 × 1828 的图片，不含备注 |
| 对比审查进度 | 两份完整看板 | 仅含行号、计数和变化类型的 Markdown 或 JSON |
| 拆分待审文件 | 筛选结果中所有待审文件 | 导出单个或全部批次的 Markdown 或 JSON |
| 目录审查进度 | 全部筛选结果 | Markdown 或 JSON 目录汇总，可隐藏目录名称 |
| Markdown | 全部筛选结果 | 路径、变更类型、增删行数、勾选状态和备注 |
| `.quilt.json` | 整个看板或单独导出的筛选结果 | 标题、文件信息、进度和备注，用于恢复审查 |

**隐私提醒**　解析和导出都在本地完成，不用登录或提供令牌。看板仅保存在当前标签页的内存中，没有遥测。点击源码链接会打开 GitHub。导出文件不包含补丁正文，但路径、标题、手写备注仍可能包含敏感信息。分享文件或在在线白板中打开前，请先检查内容。

## 只分享进度，隐藏名称和备注

打开 **导出**，勾选 **隐藏名称并移除备注**。地图、清单和看板副本会改用通用标题和编号路径。例如，把 `tests/sum.test.ts` 改名为 `tests/price.test.ts` 的记录，在副本里可能显示为 `Group 03/Previous 001` → `Group 03/File 008`。同一看板内，翻页和筛选不会改变编号。

当前看板仍保留原始内容。**需要保留原名和备注时，请取消勾选，另存一份审查文件。** 隐藏后的副本无法还原这些信息。勾选状态会在当前标签页内保持，直到手动取消。导出的分组、变更类型、增删行数和审查进度仍可能让人认出具体改动，分享前请先检查。

## 命令行

下载仓库源码后，在源码目录用 Node.js 20 或更高版本运行，不用安装依赖。可以传入文件路径或从标准输入读取。以下示例适用于使用 UTF-8 的终端。

```sh
node cli.cjs --demo --format svg > example.svg
node cli.cjs --title "结账改版" --format excalidraw work.diff > board.excalidraw
node cli.cjs --format md saved.quilt.json > review.md
node cli.cjs --mask --format svg saved.quilt.json > shared.svg
git diff --no-color HEAD | node cli.cjs --format json > work.quilt.json
node cli.cjs --only pending --format json examples/checkout.quilt.json > pending.quilt.json
node cli.cjs --only noted --mask examples/checkout.quilt.json > notes-review.md
node cli.cjs --help
```

`--only pending`、`--only reviewed` 和 `--only noted` 分别筛选待审查、已审查和有备注的文件。先按原始内容筛选，再分页。搭配 `--mask` 时保留整张看板的编号，移除备注。没有匹配项时退出码为 1，标准输出为空。重定向会提前打开目标文件，请勿使用原文件名。

每页最多 24 个文件段。导出多页 SVG 或 Excalidraw 时，请加上 `--page 1`、`--page 2` 等页码。加 `--equal` 可生成等面积色块。默认输出 Markdown，PNG 需要在浏览器里导出。

## 适用范围

- 使用 UTF-8 编码、带标准 `a/` 和 `b/` 前缀的 Git 补丁，或带成对文件头的统一差异格式。输入文件和审查文件上限为 8 MiB、2,000 个文件段。每个文件的备注最多 500 个 UTF-16 代码单元。
- 支持多段变更、带空格或 Git 转义的路径、复制、改名、空文件、二进制标记和仅权限变更。同一文件在补丁中出现多段独立文件头时会显示多个色块。
- 不支持合并差异、按词比较、带终端颜色的输出或纯统计结果。合并提交可以改用两个版本之间的普通差异。地图不验证补丁能否应用。

## 构建与测试

```sh
node --test test.cjs batches.test.cjs merge.test.cjs progress.test.cjs
node build.cjs
```

构建脚本会生成 `dist/DiffQuilt.html` 并输出 SHA-256。安装了 Git 时，测试会在临时目录生成真实补丁，逐项与 `git diff --numstat -z` 比对。测试不会创建提交。

## 设计参考

[Excalidraw](https://github.com/excalidraw/excalidraw) 提供了可编辑的白板格式。[Obsidian Excalidraw](https://github.com/zsviczian/obsidian-excalidraw-plugin) 将绘图融入笔记，[git-diff-chart](https://github.com/zinefer/git-diff-chart) 把 Git 改动转成 [Mermaid](https://github.com/mermaid-js/mermaid) 图表。DiffQuilt 独立实现了矩形树图和可保存的审查进度。

本项目由 OpenAI Codex 协助开发，与上述项目没有隶属关系。
