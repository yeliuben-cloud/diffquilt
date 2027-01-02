# DiffQuilt

**Turn a Git diff into a map you can check off.** Spot the busiest directories, write a note on a file, and send a review checklist to a teammate. Works offline in one HTML file.

[Download DiffQuilt.html](https://github.com/yeliuben-cloud/diffquilt/releases/latest/download/DiffQuilt.html) · [Editable Excalidraw example](https://github.com/yeliuben-cloud/diffquilt/releases/latest/download/Checkout.excalidraw) · [简体中文](README.zh-CN.md)

![Review map of a checkout change with 11 files across five directories, four marked reviewed](preview.svg)

## Try it in a minute

1. Download **DiffQuilt.html** and open the saved file in a modern browser. The sample is a fictional checkout change. Select a tile to see the full path, including the previous name for a rename.
2. Run the following command in a Git repository, then drop the resulting file onto the page. You can also paste a unified diff directly.

```sh
git diff --no-color --output=work.diff HEAD
```

3. Click a directory under the map to narrow the review. Check off a file or focus a tile and press **Space**. Press **N** to add a note.
4. Choose **Export → Review file** before closing the tab. Open that file later to resume. Choose **Markdown checklist** to share the review in a pull request.

The command includes staged and unstaged changes to tracked files. For a staged-only patch, use `git diff --cached --no-color --output=staged.diff`. For a branch, compare against your base, for example `git diff --no-color --output=branch.diff main...HEAD`. Keep raw patch files out of commits. They can contain source code and secrets.

## Review workflow

Download the [sample review](examples/checkout.quilt.json) with **Download raw file** and drop it in the app. Four of eleven files are reviewed. Choose **Pending → Export → Filtered review copy** to hand off just the seven remaining files. The copy includes all matching pages and keeps the title and notes unless masking is on. **Review file** always saves the whole board. Keep a full copy because exported subsets do not sync or merge.

[Follow the example step by step](docs/REVIEW-WORKFLOW.md) · [Release history](CHANGELOG.md)

## Find the remaining work by folder

Open [the checkout review](examples/checkout.quilt.json) in the HTML app. Click **By folder** beside the review count or **Export → Directory progress**. The [worked report](examples/checkout-coverage.md) shows 7 pending files, 68 pending text lines and 1 pending binary. The API folder has 3 pending files, covering 34 lines.

- Choose depth 1 for top-level groups, depth 2 to separate `web/checkout` from `web/styles`, or **Full path** for each immediate parent. Files in the repository root are shown as `./`.
- Click an unmasked group to narrow the queue, or save the aggregate as Markdown or JSON. Directory progress includes all matching pages, regardless of tile size. Use **Clear filters** to return to the whole review.
- Each file counts once, under its current path. Pending lines are additions plus deletions in unreviewed text files. A binary or rename-only file can need review with no counted lines. The totals measure review progress.
- Reports omit the review title, file names, old paths and notes. **Hide directory names** assigns group numbers before filtering. Group numbers are stable for a given full board and depth. Changing the board or depth may renumber them. Counts remain visible.

```sh
node cli.cjs --format coverage examples/checkout.quilt.json
node cli.cjs --format coverage-json --depth 2 --mask --only pending examples/checkout.quilt.json
node cli.cjs --folder web/checkout --format json examples/checkout.quilt.json > checkout-only.quilt.json
```

`--depth` accepts 1 through 8 or `full` for the two coverage formats. A directory report is a summary, so it cannot be reopened as a review. `--folder` works with every format. Give a case-sensitive, slash-separated folder relative to the repository without a trailing slash. It selects that entire subtree. Use `.` for top-level files only. Filters run before pagination. A report for a subset says **Filtered selection**.

## Split pending work between reviewers

Open the [checkout review](examples/checkout.quilt.json), choose **Export → Split pending work** and set **Batches** to 3. Seven pending files across all matching pages form [three checklists](examples/checkout-batches.md) with weights **24, 23 and 22**. Choose one or all batches to export. Click an unmasked batch to pin its files in the queue. Checkboxes still update the main board. **Clear filters** releases the batch.

```sh
node cli.cjs --format batches --batches 3 examples/checkout.quilt.json
node cli.cjs --format batches-json --batches 3 --batch 2 --mask examples/checkout.quilt.json
```

Each changed text line counts once. A binary or zero-line change counts as one unit. The heaviest pending file goes to the lightest batch, breaking ties by fewer files and then batch number. Equal files keep the original board order. This approximates workload. Read the assignments before dividing tasks, especially for complex changes or assets.

- Request 1–32 batches (default 2). Empty groups are omitted. Use `--batch N` for one group's details. The JSON `count` describes the full split, even in a single-group export. `number` identifies a file by its one-based position on the original board.
- `--folder` and `--only noted` narrow the queue before splitting. Reviewed files always stay out. Pinned groups are temporary. Export all planned assignments before marking files, since replanning considers the remaining work.
- Batch reports omit previous paths, notes and the review title. **Hide paths** or `--mask` replaces current paths with board-wide aliases. Counts, group labels and original row numbers remain visible. Batch JSON is an assignment report. Use `.quilt.json` to resume a review.

## Bring a reviewed subset back

Open the [full board](examples/checkout.quilt.json) and choose **Merge review** to select the [return file](examples/returned.quilt.json). Check the original patch revision, then inspect the preview. Two files can be marked reviewed and one receives a note. The two notes on `api/routes/orders.ts` conflict. Skip the conflict to keep the local row intact and move from 4/11 to 6/11 reviewed. Choose **Export → Review file** to save the full result.

```sh
node cli.cjs --merge examples/returned.quilt.json --format merge-report examples/checkout.quilt.json
node cli.cjs --merge examples/returned.quilt.json --skip-conflicts --format json examples/checkout.quilt.json > updated.quilt.json
```

Use an **unmasked** filtered review copy from the same revision. Batch reports are for planning. A `.quilt.json` snapshot stores change counts and paths, so different code can have identical metadata. Confirm the actual commit and diff options independently. The operation considers the full local board, including filtered-out files.

- Match unique, case-sensitive paths with identical change kind, source path, binary flag, lines added and removed, and hunk count. Unknown, repeated, generated alias paths and changed metadata cause conflicts.
- Marks only advance. Notes only fill empty slots. A different nonblank note blocks the entire row. Reapplying the same return adds nothing.
- The report gives one-based row positions and reasons without titles, paths or note bodies. JSON output contains the complete board. Any conflict stops JSON output unless you explicitly skip conflicted rows. Use a new destination file. Each input and the output must fit 8 MiB.

## What changed since the last review?

Open the [current board](examples/checkout.quilt.json), then **Export → Compare checkpoints → Choose earlier board**. Select the [earlier board](examples/earlier.quilt.json). Three reviewed files became four. Two were completed and one reopened. One note was created, one edited and one cleared. [See the exported report](examples/progress.md).

```sh
node cli.cjs --since examples/earlier.quilt.json --format progress examples/checkout.quilt.json
node cli.cjs --since examples/earlier.quilt.json --format progress-json examples/checkout.quilt.json
```

- Use two full, unmasked snapshots. The comparison reads everything, including hidden rows. Neither board changes. The browser can show paths locally. Markdown and JSON exports always omit titles, file names and note text. Row numbers and counts can still identify work.
- Only unique exact paths with identical change metadata are comparable. Reordered rows still match. A path present on just one board enters or leaves the scope. Different metadata is reported separately. None of these cases earns a completed review. Duplicate and recognized masked paths stop the comparison.
- Notes and review status can change on the same row. Numbers start at 1 on each board. Events are in current order, followed by removed paths. A matching snapshot cannot prove that the underlying code is identical. Check the commit and diff options separately.

## Read the map

Colors group top-level folders. In **By lines** mode, area reflects additions plus deletions on the current page. Weights are clamped to 0.45–3 times the page average so small changes and binary files stay clickable. Use **Equal tiles** for an inventory. The review queue shows exact counts. A large file may just be generated code. Read the diff itself before marking it reviewed.

The top counters cover the whole board. Search matches current and previous paths. You can also filter by pending, reviewed or annotated files.

| Export | Scope | What you get |
| --- | --- | --- |
| Excalidraw | Current page | Each tile is a group of editable rectangles and text. Open it in Excalidraw and move a group to plan the review. |
| SVG or PNG | Current page | A scalable poster or a 2800 × 1828 image, without notes. |
| Compare checkpoints | Both full boards | Row-level Markdown or JSON with no paths or note text. |
| Split pending work | Matching pending files | Markdown or JSON for all batches or one selected batch. |
| Directory progress | All matching files | Markdown or JSON aggregates with optional directory aliases. |
| Markdown | All matching files | Task list with paths, change types, counts, review status and notes. |
| `.quilt.json` | Whole board or an explicit filtered copy | A portable snapshot with the title, file metadata, notes and progress. |

**Privacy.** Parsing and exporting run locally. No API token, telemetry, external fonts or runtime packages. The app keeps review state in memory. The GitHub link opens this repository when clicked. DiffQuilt omits hunk contents from exports. Paths, titles, and anything you type in notes can still be sensitive. Inspect exports before sharing, including before opening a file in a hosted editor.

## Share progress without names or notes

In **Export**, check **Mask names and remove notes**. Maps, checklists and saved reviews use a neutral title and numbered paths. For example, a rename from `tests/sum.test.ts` to `tests/price.test.ts` might appear as `Group 03/Previous 001` → `Group 03/File 008`. Numbers stay consistent across pages and filters on the same board.

Your open review stays intact. **Save a separate review file with the box unchecked** if you need the original names or notes later. A masked copy cannot restore them. The setting stays on for subsequent exports in this tab until you turn it off. Check the result before sharing. Grouping, change types, line counts and review progress can still identify a change.

## Use the CLI

From the downloaded source directory, use Node.js 20 or newer. No package installation is needed. Pass a patch or saved review as a filename, or pipe it through stdin. The following examples use a UTF-8 shell.

```sh
node cli.cjs --demo --format svg > example.svg
node cli.cjs --title "Checkout" --format excalidraw work.diff > board.excalidraw
node cli.cjs --format md saved.quilt.json > review.md
node cli.cjs --mask --format svg saved.quilt.json > shared.svg
git diff --no-color HEAD | node cli.cjs --format json > work.quilt.json
node cli.cjs --only pending --format json examples/checkout.quilt.json > pending.quilt.json
node cli.cjs --only noted --mask examples/checkout.quilt.json > notes-review.md
node cli.cjs --help
```

`--only pending`, `--only reviewed` and `--only noted` select rows from the original board before pagination. With `--mask`, exported aliases keep their board-wide numbers and notes are removed. Empty selections exit 1 without writing a report. Use a new output path each time. Shell redirection opens the destination before the command runs.

Maps show up to 24 file sections per page. For longer patches, specify `--page 1`, `--page 2`, and so on with SVG or Excalidraw. Add `--equal` to give every tile equal area. The default output is Markdown. PNG export uses a browser canvas.

## Input and limits

- Use a UTF-8 Git patch with standard `a/` and `b/` prefixes, or a unified diff with paired file headers. Input and review files are capped at 8 MiB and 2,000 file sections. Notes are limited to 500 UTF-16 code units per file.
- Handles multiple hunks, Git-quoted paths, spaces, copies, renames, empty files, binary markers and mode-only changes. Binary contents are never decoded into a preview. Repeated file sections get separate tiles.
- Combined merge diffs, word diffs, colored terminal output and diff statistics alone are unsupported. Compare two revisions to produce a regular patch. DiffQuilt summarizes input and does not check whether a patch applies cleanly.

## Build and test

```sh
node --test test.cjs batches.test.cjs merge.test.cjs progress.test.cjs
node build.cjs
```

The build creates `dist/DiffQuilt.html` and prints its SHA-256. It normalizes line endings and generates a content security policy from the bundled scripts. The tests include a temporary local Git index, compared with `git diff --numstat -z` when Git is available. No commit is created.

[patch.js](patch.js) parses patches and validates snapshots. [quilt.js](quilt.js) lays out the tiles and produces the shared exports. [app.js](app.js) and [cli.cjs](cli.cjs) are the browser and terminal entry points.

## Inspiration

[Excalidraw](https://github.com/excalidraw/excalidraw) inspired the editable board. [Obsidian Excalidraw](https://github.com/zsviczian/obsidian-excalidraw-plugin) brings drawings into a note-taking workflow. [git-diff-chart](https://github.com/zinefer/git-diff-chart) turns Git changes into [Mermaid](https://github.com/mermaid-js/mermaid) diagrams. DiffQuilt uses an independent treemap implementation and adds review state you can save locally.

Built with help from OpenAI Codex. This project is independent of the projects linked above.
