"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync, execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const P = require("./patch.js");
const Q = require("./quilt.js");
const demo = require("./demo.js");
const build = require("./build.cjs");
const sample = () => P.parse(demo);
const change = "--- a/f\n+++ b/f\n@@ -1 +1 @@\n-old\n+new\n";
const emptyFile = n => "diff --git a/" + n + " b/" + n + "\nnew file mode 100644\n";

test("sample counts, rename and binary file", () => {
  const files = sample();
  assert.deepEqual(P.stats(files), { count: 11, added: 100, removed: 37, done: 0 });
  assert.equal(files.find(f => f.kind === "renamed").before, "tests/sum.test.ts");
  assert.equal(files.find(f => f.binary).path, "docs/cart.png");
});

test("header-looking code and empty lines count toward their hunk", () => {
  const patch = "--- a/f\n+++ b/f\n@@ -1,3 +1,3 @@ section\n context\n--- fake\n-\n+++ fake\n+\n";
  const files = P.parse(patch + "@@ -8 +8 @@\n-1\n\\ No newline at end of file\n+2\n\\ No newline at end of file");
  assert.deepEqual(P.stats(files), { count: 1, added: 3, removed: 3, done: 0 });
  assert.equal(files[0].hunks, 2);
  assert.equal(files[0].path, "f");
});

test("unified patches with dates, CRLF, BOM and multiple sections", () => {
  const src = "--- /dev/null\t1970\n+++ b/a b.txt\t2019\n@@ -0,0 +1 @@\n+hello\n" +
    "--- old\tdate\n+++ /dev/null\n@@ -1 +0,0 @@\n-bye\n";
  const files = P.parse("\uFEFF" + src.replaceAll("\n", "\r\n"));
  assert.deepEqual(files.map(f => [f.path, f.kind]), [["a b.txt", "added"], ["old", "deleted"]]);
});

test("Git C quoting, octal UTF-8, and ambiguous spaces in unquoted names", () => {
  const name = '\\344\\270\\255\\346\\226\\207\\t\\"x\\\\y';
  const patch = 'diff --git "a/' + name + '" "b/' + name + '"\nold mode 100644\nnew mode 100755\n';
  const files = P.parse(patch + emptyFile("space b/sub name") + emptyFile("名字 + 文件"));
  assert.equal(files[0].path, '中文\t"x\\y');
  assert.equal(files[0].kind, "mode");
  assert.equal(files[1].path, "space b/sub name");
  assert.equal(files[2].path, "名字 + 文件");
  assert.throws(() => P.parse('diff --git "a/\\377" "b/\\377"\nnew file mode 100644\n'), /bad-path/);
});

test("copy, rename, binary, deletion and mode-only changes without hunks", () => {
  const rows = P.parse([
    "diff --git a/a b/b", "similarity index 100%", "copy from a", "copy to b",
    "diff --git a/a b/new name", "rename from a", "rename to new name",
    "diff --git a/bin b/bin", "GIT binary patch", "literal 4", "Lcdemo",
    "diff --git a/gone b/gone", "deleted file mode 100644",
    "diff --git a/file b/file", "old mode 100644", "new mode 100755"
  ].join("\n"));
  assert.deepEqual(rows.map(f => f.kind), ["copied", "renamed", "modified", "deleted", "mode"]);
  assert.equal(rows[0].before, "a");
  assert.equal(rows[1].path, "new name");
  assert.ok(rows[2].binary);
  assert.equal(P.stats(rows).added, 0);
});

test("truncated hunks, mispaired metadata, merge diffs and non-patches", () => {
  for (const bad of [
    change.slice(0, -5), change.replace("-1 +1", "-1,2 +1,2"), change.replace("-1 +1", "-1,0 +1,0"),
    "diff --git a/x b/y\nrename from x\n", "diff --git a/x b/y\ncopy to y\n",
    "diff --git a/x b/y\nrename from x\ncopy to y\n", "diff --git a/a b/a\n",
    "--- a/a\n+++ b/a\n", "--- a/a\n+++ b/a\n@@ -1 +x @@"
  ]) assert.throws(() => P.parse(bad), /incomplete/);
  assert.throws(() => P.parse("diff --cc merge.txt\n"), /combined/);
  assert.throws(() => P.parse(change + "\0"), /bad-patch/);
  assert.throws(() => P.parse("no changes"), /bad-patch/);
});

test("file count and byte limits", () => {
  assert.throws(() => P.parse(emptyFile("x").repeat(P.MAX_FILES + 1)), /too-many/);
  assert.throws(() => P.parse("é".repeat(P.MAX_BYTES / 2 + 1)), /too-large/);
  assert.throws(() => P.restore("A".repeat(P.MAX_BYTES + 1)), /too-large/);
});

test("large valid boards fall back to compact JSON before the byte limit", () => {
  const files = Array.from({ length: P.MAX_FILES }, (_, id) => ({
    id, path: "x".repeat(4050 - String(id).length) + id, before: null,
    kind: "added", binary: false, added: 0, removed: 0, hunks: 0,
    done: false, note: ""
  }));
  const board = P.snapshot("Large board", files);
  assert.ok(Buffer.byteLength(board) <= P.MAX_BYTES);
  assert.equal(board[0], "{");
  assert.equal(board.includes("\n  \"format\""), false);
  assert.equal(P.restore(board).files.length, P.MAX_FILES);
});

test("exactly 8 MiB round-trips even when a final LF would overflow", () => {
  const files = Array.from({ length: P.MAX_FILES }, (_, i) => ({
    path: String(i).padStart(4050, "a"), before: null, kind: "added", binary: false,
    added: 0, removed: 0, hunks: 0, done: false, note: i === 0 ? "界" : ""
  }));
  const title = "边界";
  let left = P.MAX_BYTES - Buffer.byteLength(JSON.stringify({ format: "diffquilt/1", title, files }));
  assert.ok(left > 0);
  for (const f of files.slice(1)) {
    f.note = "a".repeat(Math.min(left, P.MAX_NOTE));
    left -= f.note.length;
    if (!left) break;
  }
  assert.equal(left, 0);
  const board = P.snapshot(title, files);
  assert.equal(Buffer.byteLength(board), P.MAX_BYTES);
  assert.equal(P.restore(board).files[0].note, "界");
  files[0].note += "x";
  assert.throws(() => P.snapshot(title, files), /too-large/);
});

test("renamed paths keep U+FEFF when it is part of the file name", () => {
  const [entry] = P.parse('diff --git "a/\\357\\273\\277old" "b/\\357\\273\\277new"\n' +
    'similarity index 100%\nrename from "\\357\\273\\277old"\nrename to "\\357\\273\\277new"\n');
  assert.equal(entry.before, "\uFEFFold");
  assert.equal(entry.path, "\uFEFFnew");
});

test("review round trip preserves notes, ignores unknown fields and reassigns ids", () => {
  const files = sample();
  files[0].done = true;
  files[2].note = "第二行\nCheck <width> & space";
  const json = P.snapshot("Team", files);
  const data = JSON.parse(json);
  data.files[1].id = 42;
  data.files[1].extra = "unknown";
  const board = P.restore(JSON.stringify(data));
  assert.deepEqual(board, { title: "Team", files });
  assert.equal(P.snapshot(board.title, board.files), json);
});

test("malformed review states cannot become tiles", () => {
  for (const delta of [{ added: -1 }, { removed: "3" }, { hunks: 1.1 }, { note: "a".repeat(501) },
    { done: 1 }, { path: null }, { path: "a/" }, { path: "bad\0name" }, { binary: "false" },
    { kind: "renamed", before: null }, { kind: "custom" }]) {
    const state = JSON.parse(P.snapshot("Title", sample()));
    Object.assign(state.files[0], delta);
    assert.throws(() => P.restore(JSON.stringify(state)), /bad-board/);
  }
  for (const invalid of ["null", "{}", "{", '{"format":"diffquilt/1","title":"T","files":[]}'])
    assert.throws(() => P.restore(invalid), /bad-board/);
});

test("exporters omit patch contents and restrict notes to review and Markdown", () => {
  const files = P.parse(change.replace("+new", "+ONLY_IN_SOURCE"));
  files[0].note = "ONLY_IN_NOTE";
  for (const data of [P.snapshot("X", files), Q.svg(files), Q.scene(files), Q.markdown(files)])
    assert.doesNotMatch(data, /ONLY_IN_SOURCE/);
  for (const data of [Q.svg(files), Q.scene(files)]) assert.doesNotMatch(data, /ONLY_IN_NOTE/);
  assert.match(P.restore(P.snapshot("X", files)).files[0].note, /ONLY_IN_NOTE/);
  assert.match(Q.markdown(files), /ONLY&#95;IN&#95;NOTE/);
});

test("SVG and Markdown escape names, titles, control characters and notes", () => {
  const files = P.parse(change);
  files[0].path = 'a/<tag>&"x"\n.md';
  files[0].note = "<b>@team</b> [link](url)\n- [x] fake";
  files[0].done = true;
  const opts = { title: "A&B <t> \u202e" };
  const svg = Q.svg(files, opts);
  assert.match(svg, /A&amp;B &lt;t&gt; \\u202e/);
  assert.doesNotMatch(svg, /<tag>|\u202e/);
  const md = Q.markdown(files, opts);
  assert.doesNotMatch(md, /<b>|<tag>|@team|\[link\]/);
  assert.equal(md.split("\n").filter(line => line.startsWith("- [x]")).length, 1);
});

test("Excalidraw tiles group editable shapes and labels under stable ids", () => {
  const files = sample();
  files[4].done = true;
  const scene = JSON.parse(Q.scene(files));
  assert.equal(scene.type, "excalidraw");
  assert.equal(scene.version, 2);
  assert.equal(new Set(scene.elements.map(e => e.id)).size, scene.elements.length);
  for (const f of files) {
    const parts = scene.elements.filter(e => e.groupIds.includes("dq-tile-" + f.id));
    assert.equal(parts[0].type, "rectangle");
    assert.ok(parts.some(e => e.type === "text" && e.text === Q.basename(f.path)));
    assert.equal(parts.some(e => e.text === "✓"), f.done);
  }
  assert.deepEqual(scene, JSON.parse(Q.scene(files)));
});

test("layouts cover each file once, stay in bounds and never overlap", () => {
  for (let n = 1; n <= Q.PAGE; n++) {
    const files = Array.from({ length: n }, (_, id) => ({ id, path: (id % 7) + "/" + id,
      added: id === 1 ? 1e6 : id % 4, removed: 0 }));
    for (const [w, h] of [[1324, 704], [308, 405], [620, 400]]) for (const equal of [false, true]) {
      const boxes = Q.layout(files, w, h, { equal });
      assert.equal(new Set(boxes.map(b => b.file.id)).size, n);
      assert.ok(Math.abs(boxes.reduce((s, b) => s + b.w * b.h, 0) - w * h) < 1e-5);
      boxes.forEach((b, i) => {
        assert.ok(b.w > 0 && b.h > 0 && b.x >= 0 && b.y >= 0);
        assert.ok(b.x + b.w <= w + 1e-6 && b.y + b.h <= h + 1e-6);
        if (equal) assert.ok(Math.abs(b.w * b.h - w * h / n) < 1e-5);
        for (const a of boxes.slice(0, i)) {
          assert.ok(b.x + b.w <= a.x + 1e-6 || a.x + a.w <= b.x + 1e-6 ||
            b.y + b.h <= a.y + 1e-6 || a.y + a.h <= b.y + 1e-6);
        }
      });
    }
  }
  assert.throws(() => Q.layout(sample().concat(sample(), sample()), 500, 500), /too-many-tiles/);
});

test("the reproducible offline build authorizes only its five inline scripts", () => {
  const html = build();
  assert.equal(html, build());
  assert.doesNotMatch(html, /<script src=|<link rel="stylesheet"/);
  assert.match(html, /connect-src 'none'/);
  const scripts = Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g), m => m[1]);
  const hashes = scripts.map(s => "'sha256-" + createHash("sha256").update(s).digest("base64") + "'");
  assert.equal(scripts.length, 5);
  assert.equal(html.match(/script-src ([^;]+)/)[1], hashes.join(" "));
});

function cli(args, input = "") {
  return spawnSync(process.execPath, [path.join(__dirname, "cli.cjs"), ...args],
    { input, encoding: "utf8", windowsHide: true });
}

test("CLI reads stdin, saved reviews and sample, with no stdout on error", () => {
  const board = cli(["--title", "My changes", "--format", "json"], change);
  assert.equal(board.status, 0, board.stderr);
  assert.equal(P.restore(board.stdout).title, "My changes");
  assert.match(cli(["-"], board.stdout).stdout, /^### My changes/);
  assert.equal(cli(["--demo", "--format", "svg"]).stdout, Q.svg(sample(), { title: "Checkout refresh" }));
  for (const args of [["--format", "png"], ["--title"], ["--equal"], ["--demo", "other"]]) {
    const res = cli(args);
    assert.equal(res.status, 1);
    assert.equal(res.stdout, "");
    assert.match(res.stderr, /DiffQuilt/);
  }
});

test("masking substitutes all names, drops free text and preserves review work", () => {
  const files = sample();
  files[1].done = true;
  files[7].note = "review_CANARY_比价";
  files[7].extra = "unknown_CANARY";
  const copy = structuredClone(files);
  const masked = Q.maskedBoard(files);
  assert.deepEqual(files, copy);
  assert.deepEqual(P.stats(masked.files), P.stats(files));
  assert.deepEqual(masked.files.map(f => [f.kind, f.hunks, f.binary, f.done]),
    files.map(f => [f.kind, f.hunks, f.binary, f.done]));
  assert.ok(masked.files.every(f => f.note === ""));
  assert.equal(masked.title, "Masked review");
  assert.equal(masked.files[0].path, "Group 01/File 001");
  assert.equal(masked.files[2].path, "Group 01/File 003");
  assert.notEqual(masked.files[7].path, masked.files[7].before);
  assert.equal(masked.files[7].before, "Group 03/Previous 001");
  assert.equal(masked.files[10].path, "Group 05/File 011");
  assert.deepEqual(masked, Q.maskedBoard(masked.files));
  assert.doesNotMatch(JSON.stringify(masked), /CANARY|tests\/|\.tsx|sum\.test|cart/i);
  assert.deepEqual(P.restore(P.snapshot(masked.title, masked.files)), masked);
});

test("aliases handle root files, path reuse and changes across directories", () => {
  const files = sample().slice(0, 4);
  files[0].path = "private.md";
  files[1].path = "__proto__/private.md";
  Object.assign(files[2], { kind: "copied", before: files[1].path, path: "另一个/目标.md" });
  files[3].path = files[0].path;
  const rows = Q.maskedBoard(files).files;
  assert.equal(rows[0].path, rows[3].path);
  assert.equal(rows[1].path, rows[2].before);
  assert.notEqual(Q.folder(rows[2].path), Q.folder(rows[2].before));
  assert.notEqual(Q.folder(rows[0].path), Q.folder(rows[1].path));
});

test("--mask covers every CLI output and does not leak titles or notes", () => {
  const files = sample();
  files[7].path = "HAS_SECRET/新名字.md";
  files[7].before = "WAS_SECRET/旧名字.md";
  files[7].note = "NOTE_SECRET";
  files[7].done = true;
  const state = P.snapshot("TITLE_SECRET", files);
  for (const format of ["md", "json", "excalidraw", "svg"]) {
    const out = cli(["--mask", "--format", format], state);
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /Masked review/);
    assert.match(out.stdout, /File 008/);
    assert.doesNotMatch(out.stdout, /SECRET|名字|checkout|CartPanel|\.md\b/);
  }
  const conflict = cli(["--mask", "--title", "different"], state);
  assert.equal(conflict.status, 1);
  assert.equal(conflict.stdout, "");
  assert.match(conflict.stderr, /neutral title/);
});

test("mask once before slicing so page two matches a full checklist", () => {
  const input = Array.from({ length: 25 }, (_, id) => emptyFile("work/path" + id)).join("");
  const page = cli(["--mask", "--page", "2", "--format", "svg"], input);
  assert.equal(page.status, 0, page.stderr);
  assert.match(page.stdout, /File 025/);
  assert.match(cli(["--mask"], input).stdout, /Group 01\/File 025/);
  assert.doesNotMatch(page.stdout, /File 001|path24|work\//);
});

test("CLI requires explicit pagination on large maps", () => {
  const patch = Array.from({ length: 25 }, (_, i) => emptyFile("file-" + i)).join("");
  const args = ["--format", "excalidraw"];
  assert.match(cli(args, patch).stderr, /choose --page/);
  assert.match(cli([...args, "--page", "3"], patch).stderr, /outside range/);
  const page = cli([...args, "--page", "2", "--equal"], patch);
  assert.equal(page.status, 0, page.stderr);
  assert.match(page.stdout, /file-24/);
  assert.doesNotMatch(page.stdout, /file-23/);
  assert.equal((cli([], patch).stdout.match(/^- \[ \]/gm) || []).length, 25);
});

test("real Git patches agree with git diff --numstat -z", t => {
  if (spawnSync("git", ["--version"], { windowsHide: true }).error?.code === "ENOENT")
    return t.skip("Git is not installed");
  // An isolated index and tree are enough. No commit, identity or network.
  const tmp = fs.realpathSync(os.tmpdir());
  const dir = fs.mkdtempSync(path.join(tmp, "diffquilt-"));
  t.after(() => {
    const real = fs.realpathSync(dir);
    if (path.dirname(real) !== tmp || !path.basename(real).startsWith("diffquilt-"))
      throw Error("unexpected temporary directory");
    fs.rmSync(real, { recursive: true, force: true, maxRetries: 3 });
  });
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k)));
  Object.assign(env, { GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: path.join(dir, ".git", "empty-config") });
  const git = (...args) => execFileSync("git", ["-c", "core.autocrlf=false", "-c", "core.quotePath=true",
    "-c", "core.hooksPath=.git/no-hooks", ...args], { cwd: dir, env, encoding: "utf8", windowsHide: true });
  const write = (name, contents) => fs.writeFileSync(path.join(dir, name), contents);
  git("init", "-q", "--template=");
  write("名字 space.txt", "context\n-- before\n");
  write("old name.txt", "exact rename\n");
  write("obsolete", "old\n");
  write("picture.bin", Buffer.from([0, 1, 2]));
  git("add", "-A");
  const tree = git("write-tree").trim();
  write("名字 space.txt", "context\n++ after\nmore");
  fs.renameSync(path.join(dir, "old name.txt"), path.join(dir, "新名称.txt"));
  fs.unlinkSync(path.join(dir, "obsolete"));
  write("picture.bin", Buffer.from([0, 8, 9, 7]));
  write("blank.txt", "");
  write("new file.txt", "new\n\n");
  git("add", "-A");
  const diff = (...flags) => git("diff", "--cached", "--find-renames", "--no-ext-diff", "--no-color", ...flags, tree);
  const tokens = diff("--numstat", "-z").split("\0");
  const expected = new Map();
  for (let i = 0; i < tokens.length - 1; i++) {
    const [plus, minus, name] = tokens[i].split("\t");
    const before = name ? null : tokens[++i];
    expected.set(name || tokens[++i], [before, plus, minus]);
  }
  assert.equal(expected.size, 6);
  for (const src of [diff(), diff("--binary", "--unified=0")]) {
    const files = P.parse(src);
    const actual = new Map(files.map(f => [f.path,
      [f.before, f.binary ? "-" : String(f.added), f.binary ? "-" : String(f.removed)]]));
    assert.deepEqual(actual, expected);
    assert.equal(files.find(f => f.path === "新名称.txt").kind, "renamed");
    assert.equal(files.find(f => f.path === "blank.txt").kind, "added");
    assert.equal(files.find(f => f.path === "obsolete").kind, "deleted");
  }
});

test("CLI status filters match the saved handoff and leave it intact", () => {
  const file = path.join(__dirname, "examples", "checkout.quilt.json");
  const input = fs.readFileSync(file, "utf8");
  const board = P.restore(input);
  assert.deepEqual(P.stats(board.files), { count: 11, done: 4, added: 100, removed: 37 });
  for (const [status, n] of [["pending", 7], ["reviewed", 4], ["noted", 2]]) {
    const result = cli(["--only", status, "--format", "json", file]);
    assert.equal(result.status, 0, result.stderr);
    const rows = P.restore(result.stdout).files;
    assert.equal(rows.length, n);
    assert.ok(rows.every(f => status === "noted" ? f.note : f.done === (status === "reviewed")));
    assert.deepEqual(rows.map(f => f.id), [...rows.keys()]);
  }
  assert.equal(fs.readFileSync(file, "utf8"), input);
});

test("note filtering retains board-wide aliases even when notes are stripped", () => {
  const files = sample();
  files[0].note = "   ";
  files[7].note = "TODO_PRIVATE";
  files[7].done = true;
  const input = P.snapshot("PRIVATE", files);
  for (const format of ["md", "json", "svg", "excalidraw"]) {
    const result = cli(["--only", "noted", "--mask", "--format", format], input);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /File 008/);
    assert.doesNotMatch(result.stdout, /PRIVATE|File 001|price\.test|sum\.test/);
    if (format === "json") {
      const board = P.restore(result.stdout);
      assert.equal(board.files.length, 1);
      assert.equal(board.files[0].done, true);
      assert.equal(board.files[0].note, "");
    }
  }
});

test("pagination follows filtering across a page boundary", () => {
  const files = P.parse(Array.from({ length: 50 }, (_, i) => emptyFile("x/f" + i)).join(""));
  for (const f of files) f.done = !!(f.id % 2);
  const input = P.snapshot("Test", files);
  const args = ["--only", "pending", "--mask", "--format", "svg"];
  assert.match(cli(args, input).stderr, /choose --page/);
  const last = cli([...args, "--page", "2"], input);
  assert.equal(last.status, 0, last.stderr);
  assert.match(last.stdout, /File 049/);
  assert.doesNotMatch(last.stdout, /File 050|File 025/);
  const all = cli(["--only", "reviewed"], input);
  assert.match(all.stdout, /25\/25 reviewed/);
});

test("invalid or empty selections cannot produce an unusable review", () => {
  for (const args of [["--only"], ["--only", "bad"], ["--only", "pending", "--only", "noted"],
    ["--only", "reviewed", "--format", "json"], ["--only", "noted", "--format", "svg"]]) {
    const result = cli(args, change);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /--only/);
  }
});

const reviewText = fs.readFileSync(path.join(__dirname, "examples", "checkout.quilt.json"), "utf8");
test("directory progress accounts for every file once, excludes binary bytes and omits file details", () => {
  const board = P.restore(reviewText);
  const report = Q.coverage(board.files);
  assert.deepEqual(report.totals, { files: 11, reviewed: 4, pending: 7, pendingLines: 68,
    pendingBinary: 1, added: 100, removed: 37 });
  assert.deepEqual(report.groups.map(g => g.directory), ["api", "web", "tests", "theme", "docs"]);
  assert.equal(report.groups[0].pendingLines, 34);
  assert.equal(report.groups.at(-1).pendingBinary, 1);
  const md = Q.coverageMarkdown(report);
  assert.match(md, /4\/11 reviewed · 7 pending/);
  assert.doesNotMatch(md + JSON.stringify(report), /CartPanel|Checkout handoff|response when|retry case|theme\/tokens/);
  assert.equal(P.snapshot(board.title, board.files).trim(), reviewText.replaceAll("\r\n", "\n").trim());
});
test("full and bounded directory depths keep direct children separate and preserve totals", () => {
  const all = P.restore(reviewText).files;
  const top = Q.coverage(all);
  for (const depth of [2, 3, 8, "full"]) {
    const report = Q.coverage(all, { depth });
    assert.equal(report.groups.length, 7);
    assert.equal(report.groups.find(g => g.directory === "api").files, 2);
    assert.equal(report.groups.find(g => g.directory === "web/checkout").files, 2);
    assert.deepEqual(report.totals, top.totals);
  }
  assert.equal(Q.directory("a/b/c/file.md", 2), "a/b");
  assert.equal(Q.directory("a/b/c/file.md", "full"), "a/b/c");
  for (const depth of [-1, 0, 9, 1.1, "bad"]) assert.throws(() => Q.coverage(all, { depth }), /depth/);
});
test("filtered masks keep stable directory aliases, including groups with only one noted file", () => {
  const all = P.restore(reviewText).files;
  for (const depth of [1, 2, "full"]) {
    const hidden = Q.coverage(all, { mask: true, depth });
    const input = all.filter(f => f.note.trim());
    const part = Q.coverage(input, { all, mask: true, depth });
    assert.equal(part.scope, "filtered");
    assert.equal(part.totals.files, 2);
    assert.ok(part.groups.every(g => hidden.groups.some(h => h.directory === g.directory)));
    assert.doesNotMatch(Q.coverageMarkdown(part) + JSON.stringify(part), /api|orders|checkout|empty|retry|tests/);
    if (depth === 1) assert.deepEqual(part.groups.map(g => g.directory), ["Group 02", "Group 03"]);
  }
  assert.throws(() => Q.coverage([]), /empty/);
  assert.throws(() => Q.coverage(all, { all: [], mask: true }), /unknown group/);
});
test("Markdown treats unusual folder labels as data and includes root files", () => {
  const files = P.parse(change);
  const report = Q.coverage([files[0], { ...files[0], path: "x|#<i>@a[link](bad)\n子/secret.txt" }]);
  assert.equal(report.groups.length, 2);
  const output = Q.coverageMarkdown(report);
  assert.match(output, /<code>\.\/<\/code>/);
  assert.match(output, /&#124;.*&#60;i&#62;/);
  assert.doesNotMatch(output, /secret|<i>|@a|\[link\]|^子/m);
  assert.equal(output.split("\n").filter(line => line.startsWith("| ")).length, 5);
});
test("renames, deletions and copies count under current path, never under a prior path twice", () => {
  const base = P.parse(change)[0];
  const rows = [{ ...base, kind: "renamed", before: "private/old", path: "current/a" },
    { ...base, kind: "copied", before: "private/src", path: "current/b" },
    { ...base, kind: "deleted", path: "lost/c", done: true }];
  const report = Q.coverage(rows);
  assert.equal(report.totals.files, 3); assert.equal(report.totals.pendingLines, 4);
  assert.deepEqual(report.groups.map(g => g.directory), ["current", "lost"]);
  assert.doesNotMatch(Q.coverageMarkdown(report), /private/);
});
test("coverage spans the entire 2,000-file board and all filtered pages", () => {
  const seed = P.parse(change)[0];
  const all = Array.from({ length: P.MAX_FILES }, (_, i) =>
    ({ ...seed, path: "dir" + i % 51 + "/src/" + i, id: i, done: i % 3 === 0 }));
  for (const mask of [false, true]) {
    const report = Q.coverage(all.filter(f => !f.done), { all, mask, depth: 2 });
    assert.equal(Q.coverage(all, { depth: 2, mask }).groups.length, 51);
    // The 17 groups with an index divisible by three are already fully reviewed.
    assert.equal(report.groups.length, 34);
    assert.ok(report.groups.every(g => g.pending > 0));
    assert.equal(report.totals.files, 1333);
    assert.equal(report.totals.pendingLines, 2666);
    assert.equal(report.totals.reviewed, 0);
    assert.equal(report.groups.reduce((sum, g) => sum + g.pending, 0), 1333);
  }
});
test("CLI exports Markdown and JSON directory reports, with matching filter and mask semantics", () => {
  const all = P.restore(reviewText).files;
  const input = all.filter(f => !f.done && f.path.startsWith("api/"));
  const report = Q.coverage(input, { all, mask: true, depth: 2 });
  for (const format of ["coverage", "coverage-json"]) {
    const r = cli(["--folder", "api", "--only", "pending", "--depth", "2", "--mask", "--format", format], reviewText);
    assert.equal(r.status, 0, r.stderr);
    if (format === "coverage") assert.equal(r.stdout, Q.coverageMarkdown(report));
    else assert.deepEqual(JSON.parse(r.stdout), report);
    assert.doesNotMatch(r.stdout, /api|web|response|legacy|orders/);
  }
  const plain = cli(["--format", "coverage", "--depth", "full"], reviewText);
  assert.equal(plain.stdout, Q.coverageMarkdown(Q.coverage(all, { depth: "full" })));
});
test("CLI folder selection uses path segments, keeps IDs for masking and distinguishes root files", () => {
  const names = ["root.md", "web/x", "web/lib/x", "web-ui/x", "lib/web/x"];
  const input = names.map(emptyFile).join("");
  const get = folder => P.restore(cli(["--format", "json", "--folder", folder], input).stdout).files.map(f => f.path);
  assert.deepEqual(get("."), ["root.md"]);
  assert.deepEqual(get("web"), ["web/x", "web/lib/x"]);
  assert.deepEqual(get("web/lib"), ["web/lib/x"]);
  assert.match(cli(["--mask", "--folder", "web/lib"], input).stdout, /Group 02\/File 003/);
});
test("empty selections and incompatible report flags give no partial output", () => {
  for (const params of [["--depth", "0"], ["--depth", "1.5"], ["--depth", "9"],
    ["--equal"], ["--title", "test"], ["--page", "1"], ["--folder", "not-present"],
    ["--folder", "/absolute"], ["--folder", "web/"], ["--folder", "web/../api"],
    ["--folder", "web", "--folder", "api"]]) {
    const r = cli(["--format", "coverage-json", ...params], reviewText);
    assert.equal(r.status, 1); assert.equal(r.stdout, "");
  }
  assert.equal(cli(["--depth", "full"], reviewText).status, 1);
});

test("the linked coverage example is generated directly by this version", () => {
  const files = P.restore(reviewText).files;
  const expected = fs.readFileSync(path.join(__dirname, "examples", "checkout-coverage.md"), "utf8").replaceAll("\r\n", "\n");
  assert.equal(Q.coverageMarkdown(Q.coverage(files)), expected);
});
