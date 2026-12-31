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
  "  --format md|svg|excalidraw|json   default md",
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
  let format = "md", title, file, page, only, equal = false, demo = false, mask = false;
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === "--demo") demo = true;
    else if (key === "--mask") mask = true;
    else if (key === "--equal") equal = true;
    else if (key === "--page" || key === "--title" || key === "--format" || key === "--only") {
      const value = args[++i];
      if (!value || value.startsWith("--")) throw Error("missing value for " + key);
      if (key === "--only") {
        if (only || !["pending", "reviewed", "noted"].includes(value))
          throw Error("choose one --only value: pending, reviewed or noted");
        only = value;
      }
      if (key === "--page") page = Number(value);
      if (key === "--title") title = value.trim();
      if (key === "--format") format = value;
    } else if (!file && (key === "-" || !key.startsWith("-"))) file = key;
    else throw Error("unexpected argument (see --help)");
  }
  if (demo && file) throw Error("choose either a file or --demo");
  if (mask && title !== undefined) throw Error("--mask supplies a neutral title and cannot be used with --title");
  if (!["md", "json", "svg", "excalidraw"].includes(format)) throw Error("unknown format");
  if (title !== undefined && (!title || title.length > 90)) throw Error("invalid title");
  if (!demo && (!file || file === "-") && process.stdin.isTTY) return help;
  const input = demo ? require("./demo.js") :
    await read(!file || file === "-" ? process.stdin : fs.createReadStream(file));
  const original = input.trimStart().startsWith("{") ? P.restore(input.trimStart()) :
    { files: P.parse(input), title: demo ? "Checkout refresh" : "Review" };
  const board = mask ? Q.maskedBoard(original.files) : original;
  title ??= board.title;
  // Select on the original metadata. Resolve aliases on the full board first
  // so note filtering also works on copies whose note text is removed.
  const files = board.files.filter((_, i) => {
    const f = original.files[i];
    if (only === "pending") return !f.done;
    if (only === "reviewed") return f.done;
    if (only === "noted") return !!f.note.trim();
    return true;
  });
  if (!files.length) throw Error("no files match --only " + only);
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
