# Review workflow

[简体中文](REVIEW-WORKFLOW.zh-CN.md) · [Back to DiffQuilt](../README.md)

## A handoff you can reproduce

Download [checkout.quilt.json](../examples/checkout.quilt.json) using **Download raw file**. Drop it on the app. You should see **4/11 reviewed**. Choose **Pending** and open **Export**. The filtered copy contains seven files, including the note on `api/routes/orders.ts`. The full copy contains eleven. Choose **With notes** for a two-file copy, one reviewed and one pending.

In the source directory, the following command lists only the two annotated entries. It removes the notes and gives both entries the numbers they have in the masked full board.

```sh
node cli.cjs --only noted --mask examples/checkout.quilt.json
```

Expect `1/2 reviewed` and labels ending in `File 004` and `File 007`. Selecting this filter still reveals which files carried notes. A filtered file is a separate snapshot. Keep a full copy for other reviewers.

This workflow keeps the raw patch local and shares only the review result you choose to export.

## 1. Produce a patch

Run this in the repository you are reviewing. The command includes staged and unstaged changes to tracked files.

```sh
git diff --no-color --output=work.diff HEAD
```

For a branch comparison, use `git diff --no-color --output=branch.diff main...HEAD`. Keep the patch out of commits because it can contain source code or secrets.

## 2. Open the map

Open the downloaded `DiffQuilt.html` and drop the patch onto the page. Select a directory to narrow the queue. Mark a file reviewed with the checkbox or the Space key. Press N to leave a note.

## 3. Save progress

Use **Export → Review file** to save a `.quilt.json` snapshot. It contains paths, change metadata, notes and review progress. It does not contain hunk contents.

## 4. Share deliberately

Use **Export → Markdown checklist** for a pull request description. Before sharing, inspect the result. If names or notes are sensitive, enable **Mask names and remove notes** and export a separate copy. A masked export cannot restore the original names or notes.

## 5. Reproduce from the CLI

The source directory runs on Node.js 20 or newer without installing packages.

```sh
node cli.cjs --format md saved.quilt.json > review.md
node cli.cjs --mask --format svg saved.quilt.json > shared.svg
```

SVG and Excalidraw use one page at a time for large maps. Markdown covers all matching files.

## Divide a queue among three reviewers

Open the saved sample, choose **Export → Split pending work** and ask for three batches. Compare the [assignment sheet](../examples/checkout-batches.md). The third group has 21 changed text lines and one binary file. Select **Batch 3** in the export menu and enable **Hide paths** before saving its checklist. Keep the original board to resolve the aliases. The assignment sheet is a snapshot and cannot merge reviewers' progress automatically.

## Hand off the busiest directory

1. Reopen the full [checkout example](../examples/checkout.quilt.json). Open **By folder**. The first group is `api`, with 0 of 3 files reviewed.
2. Select `api/`. The queue contains just three files. Choose **Export → Filtered review copy** if you want to hand off those files.
3. Choose **Clear filters** and return to **By folder**. Enable **Hide directory names** for an aggregate with stable labels. Compare the numbers with the [unmasked example](../examples/checkout-coverage.md).

The equivalent CLI selection is `node cli.cjs --folder api --only pending --format json examples/checkout.quilt.json`. Save the output to a new file.
