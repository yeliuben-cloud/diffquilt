"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const P = require("./patch.js");
const Q = require("./quilt.js");
const base = "examples/checkout.quilt.json", reply = "examples/returned.quilt.json";
const open = file => P.restore(fs.readFileSync(path.join(__dirname, file), "utf8"));
const cli = (...args) => spawnSync(process.execPath, ["cli.cjs", ...args], { cwd: __dirname, encoding: "utf8" });
const subset = files => P.restore(P.snapshot("Return", files));

test("reconcile reordered subsets on full paths without mutating either input", () => {
  const a = open(base), b = open(reply);
  const report = P.reconcile(a, b);
  assert.deepEqual(report.counts, { updates: 2, completed: 2, notes: 1, unchanged: 1, conflicts: 1 });
  assert.deepEqual(report.rows.map(r => r.original), [5, 8, 4, 1]);
  assert.equal(report.rows[2].reason, "note");
  const safe = JSON.stringify(report);
  for (const f of a.files.concat(b.files)) {
    assert.ok(!safe.includes(f.path));
    if (f.note) assert.ok(!safe.includes(f.note));
  }
  assert.throws(() => P.mergedSnapshot(report), /merge-conflicts/);
  report.counts.conflicts = 0;
  assert.throws(() => P.mergedSnapshot(report), /merge-conflicts/);
  assert.throws(() => P.mergedSnapshot(report, 1), /merge-conflicts/);
  assert.throws(() => P.mergedSnapshot({ ...report }, true), /bad-board/);
  const result = P.restore(P.mergedSnapshot(report, true));
  assert.equal(result.title, a.title);
  assert.equal(P.stats(result.files).done, 6);
  assert.deepEqual(result.files.map(f => f.path), a.files.map(f => f.path));
  assert.equal(result.files[4].note, b.files[0].note);
  assert.deepEqual(result.files[3], a.files[3]);
  assert.deepEqual(a, open(base));
  assert.deepEqual(b, open(reply));
  const twice = P.reconcile(result, b);
  assert.equal(twice.counts.updates, 0);
  assert.deepEqual(P.restore(P.mergedSnapshot(twice, true)), result);
});

test("never clear marks or notes, allow independent note-only contributions", () => {
  const a = open(base);
  const sent = subset([{ ...a.files[0], done: false }, { ...a.files[3], note: "   ", done: true },
    { ...a.files[1], note: "Please test this separately." }, { ...a.files[6], done: false, note: "" }]);
  const result = P.restore(P.mergedSnapshot(P.reconcile(a, sent)));
  assert.equal(result.files[0].done, true);
  assert.deepEqual(result.files[3], { ...a.files[3], done: true });
  assert.equal(result.files[1].note, sent.files[2].note);
  assert.equal(result.files[1].done, false);
  assert.deepEqual(result.files[6], a.files[6]);
});

test("detect duplicates on either side, unknown paths and generated aliases", () => {
  const a = open(base), f = a.files[4], b = subset([f, f]);
  assert.deepEqual(P.reconcile(a, b).rows.map(r => r.reason), ["ambiguous", "ambiguous"]);
  assert.equal(P.reconcile(b, subset([f])).rows[0].reason, "ambiguous");
  assert.equal(P.reconcile(a, subset([{ ...f, path: "__proto__" }])).rows[0].reason, "unknown");
  assert.equal(P.reconcile(a, subset([{ ...f, path: f.path.toUpperCase() }])).rows[0].reason, "unknown");
  const masked = Q.maskedBoard(a.files);
  assert.equal(P.reconcile(masked, masked).counts.conflicts, masked.files.length);
});

test("require all change metadata, including the source path for renames", () => {
  const a = open(base), f = a.files[4];
  for (const override of [{ kind: f.kind === "added" ? "modified" : "added" }, { binary: !f.binary },
    { added: f.added + 1 }, { removed: f.removed + 1 }, { hunks: f.hunks + 1 }]) {
    const report = P.reconcile(a, subset([{ ...f, ...override }]));
    assert.equal(report.rows[0].reason, "metadata");
  }
  const renamed = { ...f, kind: "renamed", before: "old.txt" };
  const diff = P.reconcile(subset([renamed]), subset([{ ...renamed, before: "other.txt" }]));
  assert.equal(diff.rows[0].reason, "metadata");
});

test("no merged snapshot is emitted if new notes would exceed the board budget", () => {
  const openRecord = open(base).files[0];
  const records = Array.from({ length: P.MAX_FILES }, (_, i) => ({
    ...openRecord, path: String(i) + "z".repeat(3950), note: ""
  }));
  const a = subset(records);
  const b = subset(records.slice(0, 1000).map(f => ({ ...f, note: "测".repeat(500) })));
  assert.throws(() => P.mergedSnapshot(P.reconcile(a, b)), /too-large/);
});

test("CLI stops on conflict by default, reports anonymously, permits explicit skipping", () => {
  const args = ["--merge", reply, base];
  const stopped = cli(...args, "--format", "json");
  assert.equal(stopped.status, 1);
  assert.equal(stopped.stdout, "");
  assert.doesNotMatch(stopped.stderr, /orders|api\/|retries/);
  const report = cli(...args, "--format", "merge-report");
  assert.equal(report.status, 0);
  assert.deepEqual(JSON.parse(report.stdout), P.reconcile(open(base), open(reply)));
  const result = cli(...args, "--format", "json", "--skip-conflicts");
  assert.equal(result.status, 0);
  assert.match(result.stderr, /rows: 1/);
  assert.equal(result.stdout, P.mergedSnapshot(P.reconcile(open(base), open(reply)), true));
  for (const extra of [["--only", "pending"], ["--mask"], ["--folder", "api"], ["--merge", reply]]) {
    const out = cli(...args, "--format", "json", "--skip-conflicts", ...extra);
    assert.equal(out.status, 1);
    assert.equal(out.stdout, "");
  }
});
