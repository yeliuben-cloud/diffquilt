# 交接一次审查

[English](REVIEW-WORKFLOW.md) · [返回中文说明](../README.zh-CN.md)

## 用示例核对结果

1. 打开[虚构的结账改版示例](../examples/checkout.quilt.json)，点击 GitHub 的 **Download raw file**，把下载的 JSON 拖进离线页面。
2. 确认进度为 **4/11**。只看待审查的文件，选择 **导出 → 筛选结果副本**。新文件有 7 项，其中 `api/routes/orders.ts` 带有备注。选择 **审查文件** 仍会保存全部 11 项。
3. 切换到有备注的文件，会看到两项，一项已审查，一项待审查。勾选 **隐藏名称并移除备注** 后再导出，编号仍按原看板分配。筛选方式本身可能暴露哪些文件有备注。

在源码目录运行下面的命令，也能复现最后一步。

```sh
node cli.cjs --only noted --mask examples/checkout.quilt.json
```

结果应显示 `1/2 reviewed`，两项的编号分别为 `File 004` 和 `File 007`。筛选副本和完整看板彼此独立，不自动合并。

## 换成自己的补丁

在目标仓库运行 `git diff --no-color --output=work.diff HEAD`，或把 `HEAD` 换成 `main...HEAD` 比较分支。原始补丁可能含有源码和密钥，请勿提交到仓库。把补丁拖到页面，点目录缩小范围，阅读原代码，按空格切换进度，按 N 写备注。

交接前先保存一份完整的未隐藏审查文件，再单独导出需要分享的副本。路径、标题和备注可能包含敏感信息，隐藏之后仍会保留分组、变更类型、行数与进度。请检查实际文件后再分享。

## 单独移交最忙的目录

1. 重开完整的[示例审查文件](../examples/checkout.quilt.json)，点击 **按目录**，排在首位的是尚未审查的 `api` 目录，共 3 个文件。
2. 选择 `api/`，队列应只剩 3 个文件。点击 **导出 → 筛选结果副本** 可单独移交。
3. 点击 **清除筛选** 后返回 **按目录**，启用 **隐藏目录名称**，与[未隐藏的汇总](../examples/checkout-coverage.md)核对数字。

命令行等效选择是 `node cli.cjs --folder api --only pending --format json examples/checkout.quilt.json`。请输出到新的文件。
