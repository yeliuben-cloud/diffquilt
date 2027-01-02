# Changelog

## 1.6.0 · 2027-01-02

- Compare complete review checkpoints in the browser or with --since. Separate reviewed, reopened and note events from scope changes.
- Export row-only Markdown and JSON and include a worked example.

## 1.5.0 — 2027-01-01

- Return a reviewed subset to the full board with a row-level preview, explicit revision check in the browser and conflict protection.
- Add a path-free merge report, optional conflict skipping, a worked example and tests for stale metadata, duplicate paths, preserved notes and the output size limit.

## 1.4.0 — 2027-01-01

- Split pending files across all matching pages into 1–32 batches, pin one in the queue or export a checklist for each reviewer.
- Add Markdown and JSON batch reports, a worked three-way split and stable masked file positions. Omit notes, old paths and titles in every batch report.
- Test the 2,000-file limit, ties, single-group exports, CLI errors and repeated paths.

## 1.3.0 — 2027-01-01

- Inspect directory progress across every matching page and open a group directly in the queue.
- Export aggregate Markdown and JSON with selectable depth and optional stable directory aliases.
- Filter any CLI export by folder subtree or just root files. Add a worked directory review and coverage tests.

## 1.2.0 — 2026-12-31

- Save a filtered review copy from the browser while keeping a separate full-board export.
- Select pending, reviewed or annotated files with `--only` in the CLI. Masking preserves the numbers from the original board.
- Added an eleven-file checkout exercise with English and Simplified Chinese instructions.

## 1.1.1 — 2026-12-30

- Keep valid review snapshots under the 8 MiB limit by falling back to compact JSON when the readable form is too large.
- Preserve a leading U+FEFF when it is part of a quoted Git path.
- Added regression coverage for the exact 8 MiB boundary and quoted paths.

## 1.1.0 — 2026-12-30

- Added optional masking of paths and removal of notes for every export format.
- Kept masked names stable across pages and filters while preserving the open review state.

## 1.0.0 — 2026-12-30

- Initial offline review map, CLI, saved `.quilt.json` files and editable Excalidraw export.
