#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const P = require("./patch.js");
const Q = require("./quilt.js");
const help = [
  "DiffQuilt · read a Git patch or .quilt.json and write a review to stdout",
  "",
  "  git diff HEAD | node cli.cjs --format svg > board.svg",
  '  node cli.cjs --title "Cart changes" --format excalidraw work.diff > board.excalidraw',
  "  node cli.cjs --format md saved.quilt.json > review.md",
  "",
  "  node cli.cjs --format coverage --depth 2 examples/checkout.quilt.json",
  "",
  "  node cli.cjs --format batches --batches 3 examples/checkout.quilt.json",
  "",
  "  --format FORMAT                   md (default), svg, excalidraw, json, coverage, coverage-json,",
  "                                    batches, batches-json or merge-report",
  "  --since FILE                      earlier review snapshot for the current complete board",
  "                                    use --format progress or progress-json for a private row report",
  "  --merge FILE                      reconcile a returned .quilt.json with the full input board",
  "                                    use --format merge-report for anonymous row numbers",
  "                                    or --format json to write a complete merged board",
  "  --skip-conflicts                  with --merge and --format json only, keep conflicted rows intact",
  "  --batches 1..32                   number of batches requested, default 2",
  "  --batch 1..32                     export a single batch from the split",
  "  --depth 1..8|full                 group coverage by parent directory, default 1",
  "  --folder DIR                      select a directory subtree, . for root files only",
  "  --page N                          required for maps over 24 files",
  "  --title TEXT                      override the title (1–90 characters)",
  "  --only pending|reviewed|noted     export a subset of a saved review",
  "  --mask                            replace title and paths and remove notes",
  "  --equal                           give each tile the same area",
  "  --demo                            use the included sample",
  "  --help                            show this message"
].join("\n") + "\n";

async function read(stream) {
  const buffers = [];
  let n = 0;
  for await (const chunk of stream) {
    n += chunk.length;
    if (n > P.MAX_BYTES) throw Error("too-large");
    buffers.push(chunk);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(buffers));
}

async function run(args) {
  if (args.includes("--help") || args.includes("-h")) return help;
  const seen = new Set();
  let since, merge, skipConflicts = false;
  let format = "md", title, file, page, only, depth, folder, count, batch, equal = false, demo = false, mask = false;
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key.startsWith("--")) {
      if (seen.has(key)) throw Error("repeated option " + key);
      seen.add(key);
    }
    if (key === "--demo") demo = true;
    else if (key === "--skip-conflicts") skipConflicts = true;
    else if (key === "--since") {
      since = args[++i];
      if (!since || since.startsWith("--") || since === "-") throw Error("provide an earlier review for --since");
    }
    else if (key === "--merge") {
      merge = args[++i];
      if (!merge || merge.startsWith("--") || merge === "-") throw Error("provide a return file for --merge");
    }
    else if (key === "--mask") mask = true;
    else if (key === "--equal") equal = true;
    else if (key === "--page" || key === "--title" || key === "--format" || key === "--only" || key === "--depth" || key === "--folder" || key === "--batches" || key === "--batch") {
      const value = args[++i];
      if (!value || value.startsWith("--")) throw Error("missing value for " + key);
      if (key === "--only") {
        if (only || !["pending", "reviewed", "noted"].includes(value))
          throw Error("choose one --only value: pending, reviewed or noted");
        only = value;
      }
      if (key === "--folder") {
        if (value !== "." && value.split("/").some(part => !part || part === "." || part === ".."))
          throw Error("use a relative --folder name without trailing slash, or . for root files");
        folder = value;
      }
      if (key === "--depth") {
        if (!/^(?:[1-8]|full)$/.test(value)) throw Error("--depth must be 1 through 8 or full");
        depth = value === "full" ? value : Number(value);
      }
      if (key === "--batches" || key === "--batch") {
        if (!/^(?:[1-9]|[12]\d|3[0-2])$/.test(value)) throw Error(key + " must be 1 to 32");
        if (key === "--batches") count = Number(value);
        else batch = Number(value);
      }
      if (key === "--page") page = Number(value);
      if (key === "--title") title = value.trim();
      if (key === "--format") format = value;
    } else if (!file && (key === "-" || !key.startsWith("-"))) file = key;
    else throw Error("unexpected argument (see --help)");
  }
  if (since || ["progress","progress-json"].includes(format)) {
    if (!since || !["progress","progress-json"].includes(format) ||
        [...seen].some(k=>!["--format","--since"].includes(k)))
      throw Error("use --since earlier.quilt.json --format progress or progress-json on whole boards");
    if ((!file || file==="-") && process.stdin.isTTY) throw Error("supply a current review");
    const earlier=P.restore(await read(fs.createReadStream(since)));
    const current=P.restore(await read(!file || file==="-" ? process.stdin : fs.createReadStream(file)));
    const report=P.progress(earlier,current);
    return format==="progress" ? P.progressMarkdown(report) : JSON.stringify(report,null,2)+"\n";
  }
  if (merge) {
    if (!["json", "merge-report"].includes(format) || (skipConflicts && format !== "json") ||
        [...seen].some(k => !["--format", "--merge", "--skip-conflicts"].includes(k)))
      throw Error("use --merge with --format merge-report or --format json on the complete board");
    if ((!file || file === "-") && process.stdin.isTTY) throw Error("supply the full review board");
    const base = P.restore(await read(!file || file === "-" ? process.stdin : fs.createReadStream(file)));
    const returned = P.restore(await read(fs.createReadStream(merge)));
    const report = P.reconcile(base, returned);
    if (format === "merge-report") return JSON.stringify(report, null, 2) + "\n";
    if (report.counts.conflicts && !skipConflicts) throw Error("conflicts found, inspect --format merge-report");
    const output = P.mergedSnapshot(report, skipConflicts);
    if (report.counts.conflicts) console.error("Skipped conflicting rows: " + report.counts.conflicts);
    return output;
  }
  if (skipConflicts || format === "merge-report") throw Error("this mode requires --merge");
  if (demo && file) throw Error("choose either a file or --demo");
  if (mask && title !== undefined) throw Error("--mask supplies a neutral title and cannot be used with --title");
  const report = format === "coverage" || format === "coverage-json";
  const split = format === "batches" || format === "batches-json";
  if (!split && (count !== undefined || batch !== undefined)) throw Error("choose batches or batches-json for a split");
  if (split && (page !== undefined || equal || title !== undefined || only === "reviewed"))
    throw Error("pending batches do not accept --page, --equal, --title or --only reviewed");
  if (!report && !split && !["md", "json", "svg", "excalidraw"].includes(format)) throw Error("unknown format");
  if (!report && depth !== undefined) throw Error("--depth is only for directory reports");
  if (report && (page !== undefined || equal || title !== undefined))
    throw Error("directory reports do not accept --page, --equal or --title");
  if (title !== undefined && (!title || title.length > 90)) throw Error("invalid title");
  if (!demo && (!file || file === "-") && process.stdin.isTTY) return help;
  const input = demo ? require("./demo.js") :
    await read(!file || file === "-" ? process.stdin : fs.createReadStream(file));
  const original = input.trimStart().startsWith("{") ? P.restore(input.trimStart()) :
    { files: P.parse(input), title: demo ? "Checkout refresh" : "Review" };
  const board = mask && !report && !split ? Q.maskedBoard(original.files) : original;
  title ??= board.title;
  // Select on the original metadata. Resolve aliases on the full board first
  // so note filtering also works on copies whose note text is removed.
  const files = board.files.filter((_, i) => {
    const f = original.files[i];
    if (folder !== undefined && (folder === "." ? f.path.includes("/") : !f.path.startsWith(folder + "/"))) return false;
    if (only === "pending") return !f.done;
    if (only === "reviewed") return f.done;
    if (only === "noted") return !!f.note.trim();
    return true;
  });
  if (!files.length) throw Error("no files match --only or --folder");
  if (split) {
    const plan = Q.batches(files, { all: original.files, count, mask });
    const result = batch === undefined ? plan : Q.selectBatch(plan, batch);
    return format === "batches" ? Q.batchesMarkdown(result) : JSON.stringify(result, null, 2) + "\n";
  }
  if (report) {
    const totals = Q.coverage(files, { all: original.files, depth, mask });
    return format === "coverage" ? Q.coverageMarkdown(totals) : JSON.stringify(totals, null, 2) + "\n";
  }
  if (format === "md" || format === "json") {
    if (page !== undefined || equal) throw Error("--page and --equal are for map formats");
    return format === "md" ? Q.markdown(files, { title }) : P.snapshot(title, files);
  }
  const pages = Math.ceil(files.length / Q.PAGE);
  if (pages > 1 && page === undefined) throw Error("choose --page 1 to " + pages + " for this map");
  page ??= 1;
  if (!Number.isInteger(page) || page < 1 || page > pages) throw Error("page outside range 1 to " + pages);
  const slice = files.slice((page - 1) * Q.PAGE, page * Q.PAGE);
  const options = { title, equal, inks: Q.palette(board.files), page: pages > 1 ? page + "/" + pages : "" };
  return format === "svg" ? Q.svg(slice, options) : Q.scene(slice, options);
}

run(process.argv.slice(2)).then(data => process.stdout.write(data)).catch(err => {
  console.error("DiffQuilt: " + err.message);
  process.exitCode = 1;
});
