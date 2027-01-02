/* Shared by the browser and CLI. No source lines are kept in a board. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.QuiltPatch = factory();
})(this, function () {
  "use strict";

  const MAX_BYTES = 8 * 1024 * 1024;
  const MAX_FILES = 2000;
  const MAX_PATH = 4096;
  const MAX_NOTE = 500;
  const kinds = ["modified", "added", "deleted", "renamed", "copied", "mode"];
  const encoder = new TextEncoder();
  // Git names are byte strings. A leading U+FEFF inside a quoted path is data.
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

  // Git core.quotePath emits C escapes, including octal *bytes* for UTF-8.
  function unquote(value) {
    if (value.length > MAX_PATH * 4 + 2) throw Error("bad-path");
    if (!value.startsWith('"')) return value;
    if (!value.endsWith('"')) throw Error("bad-path");
    const parts = value.slice(1, -1).split(/(\\(?:[0-7]{3}|.))/u);
    const bytes = [];
    const escapes = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, '"': 34, "\\": 92 };
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (i % 2 === 0) {
        if (p.includes("\\")) throw Error("bad-path");
        for (const byte of encoder.encode(p)) bytes.push(byte);
      } else {
        const byte = p.length === 4 ? parseInt(p.slice(1), 8) : escapes[p[1]];
        if (byte === undefined || byte > 255) throw Error("bad-path");
        bytes.push(byte);
      }
    }
    try { return decoder.decode(Uint8Array.from(bytes)); }
    catch { throw Error("bad-path"); }
  }

  function gitPair(text) {
    if (text.length > MAX_PATH * 8 + 20) throw Error("bad-path");
    let split = -1;
    if (text.startsWith('"')) {
      const first = text.match(/^"(?:\\.|[^"\\])*" /);
      if (!first) throw Error("bad-path");
      split = first[0].length - 1;
    } else {
      // A space can be part of an unquoted name, even the substring " b/".
      const mid = Math.floor(text.length / 2);
      if (text[mid] === " " && (text.slice(0, mid) === text.slice(mid + 1) ||
          (text.startsWith("a/") && text.startsWith("b/", mid + 1) &&
           text.slice(2, mid) === text.slice(mid + 3)))) split = mid;
      if (split < 0) split = text.search(/ "?b\//);
      if (split < 0) split = text.indexOf(" ");
    }
    if (split <= 0) throw Error("bad-path");
    return [unquote(text.slice(0, split)), unquote(text.slice(split + 1))];
  }

  function pairPaths(row, a, b) {
    const prefixed = (a === "/dev/null" || a.startsWith("a/")) &&
      (b === "/dev/null" || b.startsWith("b/"));
    row.before = a === "/dev/null" ? null : prefixed ? a.slice(2) : a;
    row.path = b === "/dev/null" ? row.before : prefixed ? b.slice(2) : b;
    if (a === "/dev/null") row.kind = "added";
    if (b === "/dev/null") row.kind = "deleted";
  }

  function validPath(s) {
    return typeof s === "string" && s.length > 0 && s.length <= MAX_PATH &&
      !s.includes("\0") && !s.endsWith("/");
  }

  function parse(text) {
    if (typeof text !== "string" || encoder.encode(text).length > MAX_BYTES) throw Error("too-large");
    if (text.includes("\0")) throw Error("bad-patch");
    const files = [];
    let row, prefixed, header, inBody, metadata, moveFrom, oldLeft = 0, newLeft = 0;
    function start(git) {
      row = { kind: "modified", added: 0, removed: 0, hunks: 0, binary: false };
      prefixed = git;
      header = inBody = metadata = false;
      moveFrom = null;
    }
    function finish() {
      if (!row) return;
      if (moveFrom || (!row.hunks && !metadata && !row.binary) ||
          (header && !row.hunks)) throw Error("incomplete");
      if (!validPath(row.path)) throw Error("bad-path");
      if (row.kind === "mode" && (row.hunks || row.binary)) row.kind = "modified";
      const keepOld = row.kind === "renamed" || row.kind === "copied";
      if (keepOld && !validPath(row.before)) throw Error("bad-path");
      files.push({ id: files.length, ...row, before: keepOld ? row.before : null, done: false, note: "" });
      if (files.length > MAX_FILES) throw Error("too-many");
    }

    // Consume counted hunk lines before interpreting any header-looking code.
    // Scan in place. A final newline terminates a line, it does not create
    // an extra blank context line. Short-line patches stay cheap in memory.
    let pos = text.startsWith("\uFEFF") ? 1 : 0;
    function nextLine() {
      let end = text.indexOf("\n", pos);
      if (end === -1) end = text.length;
      const line = text.slice(pos, end > pos && text[end - 1] === "\r" ? end - 1 : end);
      pos = end + 1;
      return line;
    }
    while (pos < text.length) {
      const line = nextLine();
      if (line.startsWith("\\ ")) continue; // No newline at end of file
      if (oldLeft || newLeft) {
        if (line[0] === "+" && newLeft) { newLeft--; row.added++; }
        else if (line[0] === "-" && oldLeft) { oldLeft--; row.removed++; }
        else if ((line[0] === " " || line === "") && oldLeft && newLeft) { oldLeft--; newLeft--; }
        else throw Error("incomplete");
        continue;
      }
      if (/^diff --(?:cc|combined) /.test(line) || line.startsWith("@@@ ")) throw Error("combined");
      if (line.startsWith("diff --git ")) {
        finish();
        start(true);
        pairPaths(row, ...gitPair(line.slice(11)));
        continue;
      }
      if (line.startsWith("--- ") && text.startsWith("+++ ", pos)) {
        if (!row || !prefixed || header || inBody || row.binary) {
          finish();
          start(false);
        }
        const fileName = s => unquote(s.slice(4).split("\t")[0]);
        pairPaths(row, fileName(line), fileName(nextLine()));
        header = true;
        continue;
      }
      if (!row) continue;
      if (line.startsWith("@@ ")) {
        const h = line.match(/^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/);
        if (!h || !header) throw Error("incomplete");
        oldLeft = Number(h[1] ?? 1);
        newLeft = Number(h[2] ?? 1);
        if (!oldLeft && !newLeft || Math.max(oldLeft, newLeft) > text.length) throw Error("incomplete");
        row.hunks++;
        inBody = true;
        continue;
      }
      if (inBody || !prefixed || row.binary) continue;
      if (/^Binary files .+ differ$/.test(line) || line === "GIT binary patch") row.binary = true;
      else if (line.startsWith("new file mode ")) { row.kind = "added"; metadata = true; }
      else if (line.startsWith("deleted file mode ")) { row.kind = "deleted"; metadata = true; }
      else if (line.startsWith("new mode ")) {
        if (row.kind === "modified") row.kind = "mode";
        metadata = true;
      } else {
        const move = line.match(/^(rename|copy) (from|to) (.+)$/);
        if (move) {
          if (move[2] === "from") {
            if (moveFrom) throw Error("incomplete");
            moveFrom = move[1];
          } else {
            if (moveFrom !== move[1]) throw Error("incomplete");
            moveFrom = null;
            metadata = true;
          }
          row.kind = move[1] === "rename" ? "renamed" : "copied";
          row[move[2] === "from" ? "before" : "path"] = unquote(move[3]);
        }
      }
    }
    if (oldLeft || newLeft) throw Error("incomplete");
    finish();
    if (!files.length) throw Error("bad-patch");
    return files;
  }

  const fields = ["path", "before", "kind", "binary", "added", "removed", "hunks", "done", "note"];
  function snapshot(title, files) {
    const state = {
      format: "diffquilt/1", title,
      files: files.map(file => Object.fromEntries(fields.map(k => [k, file[k]])))
    };
    // Keep the readable form whenever it fits. Near the 8 MiB safety limit,
    // indentation alone can reject an otherwise valid 2,000-file board.
    const pretty = JSON.stringify(state, null, 2) + "\n";
    if (encoder.encode(pretty).length <= MAX_BYTES) return pretty;
    const compact = JSON.stringify(state);
    const size = encoder.encode(compact).length;
    if (size > MAX_BYTES) throw Error("too-large");
    return size === MAX_BYTES ? compact : compact + "\n";
  }

  function restore(text) {
    if (encoder.encode(text).length > MAX_BYTES) throw Error("too-large");
    let state;
    try { state = JSON.parse(text); }
    catch { throw Error("bad-board"); }
    if (state?.format !== "diffquilt/1" || typeof state.title !== "string" ||
        !state.title.trim() || state.title.length > 90 || !Array.isArray(state.files) ||
        !state.files.length || state.files.length > MAX_FILES) throw Error("bad-board");
    const files = state.files.map((item, id) => {
      if (!validPath(item?.path) || !kinds.includes(item.kind) ||
          (["copied", "renamed"].includes(item.kind) ? !validPath(item.before) : item.before !== null) ||
          typeof item.binary !== "boolean" || typeof item.done !== "boolean" ||
          typeof item.note !== "string" || item.note.length > MAX_NOTE ||
          ![item.added, item.removed, item.hunks].every(n => Number.isSafeInteger(n) && n >= 0 && n <= MAX_BYTES))
        throw Error("bad-board");
      return { id, ...Object.fromEntries(fields.map(k => [k, item[k]])) };
    });
    return { title: state.title, files };
  }

  // Joins require both exact path and change metadata. A snapshot contains no
  // hunk bodies, so the reviewer must still check the revision independently.
  const sameChange = (a,b) => ["kind","before","binary","added","removed","hunks"].every(k => a[k] === b[k]);
  const proposals = new WeakMap();
  function reconcile(base, incoming) {
    function index(files) {
      const map = new Map();
      files.forEach((f, i) => map.set(f.path, map.has(f.path) ? -1 : i));
      return map;
    }
    const original = index(base.files), back = index(incoming.files);
    const next = base.files.map(f => ({ ...f }));
    const counts = { updates: 0, completed: 0, notes: 0, unchanged: 0, conflicts: 0 };
    const rows = incoming.files.map((sent, i) => {
      const pos = original.get(sent.path);
      const row = { returned: i + 1, original: pos >= 0 ? pos + 1 : null };
      function conflict(reason) {
        counts.conflicts++;
        return { ...row, status: "conflict", reason };
      }
      if (/^Group \d{2,}\/File \d{3,}$/.test(sent.path)) return conflict("alias");
      if (back.get(sent.path) === -1 || pos === -1) return conflict("ambiguous");
      if (pos === undefined) return conflict("unknown");
      const target = next[pos];
      if (!sameChange(target,sent))
        return conflict("metadata");
      if (target.note && sent.note.trim() && target.note !== sent.note) return conflict("note");
      const complete = sent.done && !target.done;
      const note = !target.note && !!sent.note.trim();
      if (!complete && !note) {
        counts.unchanged++;
        return { ...row, status: "unchanged" };
      }
      if (complete) { counts.completed++; target.done = true; }
      if (note) { counts.notes++; target.note = sent.note; }
      counts.updates++;
      return { ...row, status: "update", complete, note };
    });
    const report = { format: "diffquilt-merge/1", counts, rows };
    // Keep proposed notes out of diagnostics. Never allow edits to the preview
    // object to bypass a conflict or to mutate either input board.
    proposals.set(report, { conflicts: counts.conflicts, title: base.title, files: next });
    return report;
  }
  function mergedSnapshot(report, skipConflicts = false) {
    const plan = proposals.get(report);
    if (!plan) throw Error("bad-board");
    if (plan.conflicts && skipConflicts !== true) throw Error("merge-conflicts");
    return snapshot(plan.title, plan.files);
  }

  // A review snapshot carries no patch bytes. Compare marks only on unique,
  // unchanged metadata, never infer a review from a change in the file set.
  function progress(earlier, current) {
    function unique(files) {
      const index = new Map();
      for (let i = 0; i < files.length; i++) {
        const path = files[i].path;
        if (/^Group \d{2,}\/File \d{3,}$/.test(path)) throw Error("checkpoint-mask");
        if (index.has(path)) throw Error("checkpoint-duplicate");
        index.set(path, i);
      }
      return index;
    }
    const old = unique(earlier.files), live = unique(current.files);
    const counts = { compared:0, completed:0, reopened:0, added:0, removed:0, metadata:0,
      noteAdded:0, noteEdited:0, noteCleared:0 };
    const events = [];
    current.files.forEach((f,i) => {
      const j = old.get(f.path);
      const base = j === undefined ? null : earlier.files[j];
      let status = null, note = null;
      if (!base) status = "added";
      else if (!sameChange(base,f)) status = "metadata";
      else {
        counts.compared++;
        if (f.done !== base.done) status = f.done ? "completed" : "reopened";
        if (f.note !== base.note) {
          if (f.note.trim() && !base.note.trim()) note = "noteAdded";
          else if (!f.note.trim() && base.note.trim()) note = "noteCleared";
          else if (f.note.trim()) note = "noteEdited";
        }
      }
      if (status) counts[status]++;
      if (note) counts[note]++;
      if (status || note) events.push({before:base ? j+1 : null, after:i+1, status, note});
    });
    earlier.files.forEach((f,i)=>{
      if (!live.has(f.path)) {
        counts.removed++;
        events.push({before:i+1, after:null, status:"removed", note:null});
      }
    });
    const overview = files => ({files:files.length,reviewed:files.filter(f=>f.done).length});
    return {format:"diffquilt-progress/1", before:overview(earlier.files), after:overview(current.files),
      sameScope:!(counts.added || counts.removed || counts.metadata), counts, events};
  }

  function progressMarkdown(report) {
    const {before:a,after:b,counts:c}=report;
    const lines=["# DiffQuilt · review checkpoints","",
      "Reviewed: "+a.reviewed+"/"+a.files+" → "+b.reviewed+"/"+b.files+".",
      "Comparable rows: "+c.compared+". Completed: "+c.completed+". Reopened: "+c.reopened+".",
      "In scope: "+c.added+" added, "+c.removed+" removed, "+c.metadata+" with different metadata.",
      "Notes: "+c.noteAdded+" added, "+c.noteEdited+" edited, "+c.noteCleared+" cleared.","",
      "Rows are numbered from 1 in each board. Confirm the patch revision separately.",
      "Only identical metadata counts toward progress.","",
      "| Earlier row | Current row | Review or scope | Note |",
      "| ---: | ---: | --- | --- |"];
    const words={noteAdded:"added",noteEdited:"edited",noteCleared:"cleared"};
    for (const e of report.events) lines.push("| "+[e.before??"—",e.after??"—",e.status??"—",
      words[e.note]??"—"].join(" | ")+" |");
    if (!report.events.length) lines.push("| — | — | No changes | — |");
    return lines.join("\n")+"\n";
  }

  function stats(files) {
    let added = 0, removed = 0, done = 0;
    for (const f of files) { added += f.added; removed += f.removed; done += +f.done; }
    return { count: files.length, added, removed, done };
  }

  return { progress, progressMarkdown, parse, stats, restore, snapshot, reconcile, mergedSnapshot, MAX_BYTES, MAX_FILES, MAX_NOTE };
});
