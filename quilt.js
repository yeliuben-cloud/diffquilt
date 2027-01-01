/* Deterministic layout and exports. The viewer and both vector formats share geometry. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./patch.js"));
  else root.Quilt = factory(root.QuiltPatch);
})(this, function (Patch) {
  "use strict";

  const PAGE = 24;
  const INK = "#172131";
  const colors = [
    ["#345fdd", "#6590f3", "#80a3fc", "#9ebaff"],
    ["#50c7a6", "#76dabb", "#92e3cc", "#aeebd8"],
    ["#ffbc46", "#ffcf70", "#ffda91", "#ffe4ad"],
    ["#fc8266", "#ff9d82", "#ffb9a4", "#ffc9b9"],
    ["#ae94ef", "#c2a9fa", "#d2bcff", "#dccbff"],
    ["#69c4ea", "#82d2ef", "#a1e2fa", "#baebfc"],
    ["#c0d767", "#d0e68a", "#deefa0", "#e9f6b5"],
    ["#f890b4", "#fda9c7", "#ffc2d7", "#ffd9e7"]
  ];
  const change = f => f.added + f.removed;
  const folder = path => path.includes("/") ? path.slice(0, path.indexOf("/")) : "";
  const basename = path => path.slice(path.lastIndexOf("/") + 1);
  const display = value => String(value).replace(
    /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069\ufffe\uffff]/g,
    c => ({"\n": "\\n", "\r": "\\r", "\t": "\\t"})[c] || "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0")
  );
  const escapeXML = value => display(value).replace(/[&<>"']/g,
    c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);

  // Assign aliases across the full board, before pagination or filtering.
  // The projection includes only fields needed by an exported review.
  function maskedBoard(files) {
    const groups = new Map(), paths = new Map();
    let previous = 0;
    function alias(path, old = false) {
      if (!paths.has(path)) {
        const top = folder(path);
        if (!groups.has(top)) groups.set(top, "Group " + String(groups.size + 1).padStart(2, "0"));
        const label = old ? "/Previous " : "/File ";
        paths.set(path, groups.get(top) + label + String(old ? ++previous : paths.size + 1).padStart(3, "0"));
      }
      return paths.get(path);
    }
    // Reserve consecutive numbers for current paths. Historical paths that
    // appear only on the left side of a rename get their own sequence.
    for (const f of files) alias(f.path);
    return {
      title: "Masked review",
      files: files.map((f, id) => ({
        id, path: alias(f.path), before: f.before ? alias(f.before, true) : null,
        kind: f.kind, binary: f.binary, added: f.added, removed: f.removed,
        hunks: f.hunks, done: f.done, note: ""
      }))
    };
  }

  function palette(files) {
    const totals = new Map();
    for (const f of files) {
      const key = folder(f.path);
      totals.set(key, (totals.get(key) || 0) + change(f) + 1);
    }
    return new Map([...totals].sort((a, b) => b[1] - a[1]).map(([name], i) => [name, i % colors.length]));
  }

  // Bisect along the long side at the closest balanced prefix, first by
  // directory and then by file. A minimum visible weight keeps renames clickable.
  function divide(items, box, emit) {
    if (!items.length) return;
    if (items.length === 1) return emit(items[0], box);
    const total = items.reduce((s, i) => s + i.weight, 0);
    let left = items[0].weight, split = 1;
    while (split < items.length - 1 &&
      Math.abs(left + items[split].weight - total / 2) < Math.abs(left - total / 2)) {
      left += items[split++].weight;
    }
    const { x, y, w, h } = box;
    const across = w >= h;
    const n = (across ? w : h) * left / total;
    divide(items.slice(0, split), across ? { x, y, w: n, h } : { x, y, w, h: n }, emit);
    divide(items.slice(split), across ? { x: x + n, y, w: w - n, h } :
      { x, y: y + n, w, h: h - n }, emit);
  }

  function layout(files, width, height, { equal = false, inks = palette(files) } = {}) {
    if (files.length > PAGE) throw Error("too-many-tiles");
    const average = files.reduce((s, f) => s + change(f), 0) / files.length || 1;
    const groups = new Map();
    for (const f of files) {
      const name = folder(f.path);
      if (!groups.has(name)) groups.set(name, { name, cells: [], weight: 0 });
      const group = groups.get(name);
      const weight = equal ? 1 : Math.min(3, Math.max(0.45, change(f) / average));
      group.weight += weight;
      group.cells.push({ f, weight });
    }
    const cells = [];
    const grouped = [...groups.values()].sort((a, b) => b.weight - a.weight);
    divide(grouped, { x: 0, y: 0, w: width, h: height }, (group, box) => {
      const color = inks.get(group.name);
      group.cells.sort((a, b) => change(b.f) - change(a.f));
      group.cells.forEach((item, i) => { item.shade = i % 4; });
      divide(group.cells, box, ({ f, shade }, rect) => {
        cells.push({ ...rect, file: f, bg: colors[color][shade], fg: color === 0 && shade === 0 ? "#fff" : INK });
      });
    });
    return cells;
  }

  // Conservative em widths for fitting the same labels in a browser,
  // Excalidraw and a headless CLI without requiring a font measurement API.
  function em(c) {
    if (/[ ilIjt:.,'|!]/.test(c)) return 0.35;
    if (/[mMW@%…]/.test(c)) return 1;
    if (/[A-Z]/.test(c)) return 0.79;
    if (/[\u0000-\u02ff+\u2212]/.test(c)) return 0.63;
    return 1.08;
  }
  const measure = text => [...display(text)].reduce((n, ch) => n + em(ch), 0);
  function fit(text, budget) {
    const s = [...display(text)];
    if (measure(text) <= budget) return s.join("");
    if (budget < 1.5) return "…";
    let start = "", end = "", size = 1, a = 0, b = s.length;
    while (a < b) {
      const takeFront = (a + s.length - b) % 3 !== 2;
      const ch = takeFront ? s[a++] : s[--b];
      size += em(ch);
      if (size > budget) break;
      if (takeFront) start += ch;
      else end = ch + end;
    }
    return start + "…" + end;
  }

  function poster(files, { title = "Review", equal = false, inks = palette(files), page = "" } = {}) {
    if (!files.length) throw Error("empty");
    const blocks = [], width = 1400, height = 914;
    let group = "heading";
    const rounded = n => Math.round(n * 100) / 100;
    function rect(x, y, w, h, fill, radius = 0) {
      blocks.push({ type: "rectangle", group, x: rounded(x), y: rounded(y), w: rounded(w), h: rounded(h), fill, radius });
    }
    function label(x, y, value, size, fill, max, bold = false) {
      if (max < size) return;
      const text = fit(value, max / size);
      blocks.push({ type: "text", group, x: rounded(x), y: rounded(y), text, size, fill, bold,
        w: rounded(Math.min(max, measure(text) * size)), h: size * 1.25 });
    }
    const totals = Patch.stats(files);
    for (let i = 0; i < 4; i++) rect(42 + i % 2 * 17, 39 + Math.floor(i / 2) * 17, 15, 15, colors[i][0], 4);
    label(86, 39, "DiffQuilt", 24, INK, 170, true);
    label(245, 36, title, 28, INK, 640, true);
    const summary = totals.count + (totals.count === 1 ? " file" : " files") + "  +" +
      totals.added + "  −" + totals.removed + "   ·   " + totals.done + "/" + totals.count + " reviewed";
    const summarySize = Math.min(19, Math.floor(450 / measure(summary)));
    label(906, 35, summary, summarySize, INK, 452);
    rect(906, 68, 452, 6, "#e1e5ed", 3);
    if (totals.done) rect(906, 68, 452 * totals.done / totals.count, 6, "#345fdd", 3);
    for (const cell of layout(files, width - 76, 704, { equal, inks })) {
      const { file: f, fg, bg } = cell;
      const x = cell.x + 42, y = cell.y + 108, w = cell.w - 8, h = cell.h - 8;
      group = "tile-" + f.id;
      rect(x, y, w, h, bg, 12);
      const pad = Math.min(21, Math.max(6, Math.floor(w / 12)), Math.floor(h / 6));
      const usable = w - pad * 2;
      const name = basename(f.path);
      const nameWidth = usable - (f.done && h < 102 ? 19 : 0);
      const size = Math.max(11, Math.min(32, Math.floor(h / 4.6),
        Math.floor(nameWidth / Math.min(13, Math.max(6, measure(name))))));
      const little = Math.min(17, Math.max(12, Math.floor(size * 0.74)));
      const counts = "+" + f.added + "  −" + f.removed;
      const sub = f.binary ? "binary" : !change(f) ? f.kind : f.kind === "modified" ||
        measure(counts + " · " + f.kind) * little > usable ? counts : counts + " · " + f.kind;
      const dir = f.path.slice(0, f.path.length - name.length) || "./";
      if (h >= 102 && usable > 50) label(x + pad, y + pad, dir, little, fg, usable - (f.done ? 24 : 0));
      if (f.done) label(x + w - pad - 17, y + pad, "✓", 16, fg, 20, true);
      const top = h >= 102 ? y + h - pad - 1.3 * size - 1.5 * little :
        y + (h - size * 1.25 - (h >= 58 ? little * 1.5 : 0)) / 2;
      label(x + pad, top, name, size, fg, nameWidth, true);
      if (h >= 58) label(x + pad, top + size * 1.35 + 3, sub, little, fg, usable);
    }
    group = "footer";
    const names = [...new Set(files.map(f => folder(f.path)))];
    const show = names.slice(0, 6);
    show.forEach((name, i) => {
      rect(44 + i * 150, 852, 14, 14, colors[inks.get(name)][0], 4);
      label(66 + i * 150, 848, name || "./", 16, INK, 116);
    });
    if (names.length > show.length) label(948, 848, "+" + (names.length - show.length), 16, INK, 45);
    label(1010, 848, (equal ? "Equal tiles" : "Weighted by line changes") + (page ? " · " + page : ""), 16, "#495669", 350);
    return { width, height, blocks };
  }

  function svg(files, options = {}) {
    const { width, height, blocks } = poster(files, options);
    const lines = [
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + " " + height + '" role="img">',
      "<title>" + escapeXML(options.title || "Review") + " · DiffQuilt</title>",
      '<rect width="100%" height="100%" fill="#fafaf7"/>',
      '<g xml:space="preserve">'
    ];
    for (const b of blocks) {
      const attrs = ' x="' + b.x + '" y="' + b.y + '" fill="' + b.fill + '"';
      if (b.type === "rectangle") {
        lines.push("<rect" + attrs + ' width="' + b.w + '" height="' + b.h + '" rx="' + b.radius + '"/>');
      } else {
        lines.push("<text" + attrs + ' dy="' + b.size + '" font-family="Arial, sans-serif" font-size="' +
          b.size + '" font-weight="' + (b.bold ? 700 : 500) + '">' + escapeXML(b.text) + "</text>");
      }
    }
    lines.push("</g>", "</svg>");
    return lines.join("\n") + "\n";
  }

  function scene(files, options) {
    const elements = poster(files, options).blocks.map((b, i) => {
      const text = b.type === "text";
      const el = {
        id: "dq-" + (i + 1), type: b.type, x: b.x, y: b.y, width: b.w, height: b.h,
        angle: 0, strokeColor: text ? b.fill : "transparent", backgroundColor: text ? "transparent" : b.fill,
        fillStyle: "solid", strokeWidth: 1, strokeStyle: "solid", roughness: 0, opacity: 100,
        groupIds: ["dq-" + b.group], frameId: null, roundness: b.radius ? { type: 3, value: b.radius } : null,
        seed: 1753 * (i + 1), version: 1, versionNonce: 6569 * (i + 1), isDeleted: false,
        boundElements: null, updated: 1, link: null, locked: false
      };
      if (text) Object.assign(el, {
        text: b.text, originalText: b.text, fontSize: b.size, fontFamily: 2, textAlign: "left",
        verticalAlign: "top", containerId: null, autoResize: true, lineHeight: 1.25
      });
      return el;
    });
    return JSON.stringify({ type: "excalidraw", version: 2, source: "https://github.com/yeliuben-cloud/diffquilt",
      elements, appState: { viewBackgroundColor: "#fafaf7", gridSize: null }, files: {} }, null, 2) + "\n";
  }

  const safe = value => display(value).replace(/[\\|*_~<>#@![\]()`&]/g,
      c => "&#" + c.charCodeAt(0) + ";");

  function directory(path, depth = 1) {
    const slash = path.lastIndexOf("/");
    const parent = slash < 0 ? "" : path.slice(0, slash);
    if (depth === "full") return parent;
    if (!Number.isInteger(depth) || depth < 1 || depth > 8) throw Error("invalid depth");
    return parent.split("/", depth).join("/");
  }

  // A file contributes to exactly one directory, based on its current path.
  // Assign group aliases on the full review so filters do not renumber them.
  function coverage(files, { all = files, depth = 1, mask = false } = {}) {
    if (!files.length) throw Error("empty selection");
    const aliases = new Map(), groups = new Map();
    if (mask) for (const f of all) {
      const dir = directory(f.path, depth);
      if (!aliases.has(dir)) aliases.set(dir, "Group " + String(aliases.size + 1).padStart(2, "0"));
    }
    const counts = () => ({ files: 0, reviewed: 0, pending: 0, pendingLines: 0,
      pendingBinary: 0, added: 0, removed: 0 });
    const totals = counts();
    for (const f of files) {
      const dir = directory(f.path, depth);
      if (mask && !aliases.has(dir)) throw Error("unknown group");
      if (!groups.has(dir)) groups.set(dir, { directory: mask ? aliases.get(dir) : dir, ...counts() });
      const row = groups.get(dir);
      row.files++;
      row.added += f.added;
      row.removed += f.removed;
      if (f.done) row.reviewed++;
      else {
        row.pending++;
        if (f.binary) row.pendingBinary++;
        else row.pendingLines += change(f);
      }
    }
    for (const row of groups.values()) for (const key of Object.keys(totals)) totals[key] += row[key];
    const rows = Array.from(groups.values());
    rows.sort((a, b) => b.pending - a.pending || b.pendingLines - a.pendingLines ||
      (a.directory < b.directory ? -1 : a.directory > b.directory ? 1 : 0));
    return { format: "diffquilt-coverage/1", depth, masked: !!mask,
      scope: files.length < all.length ? "filtered" : "board", totals, groups: rows };
  }

  // Largest file first. Use positions in the complete board for stable ties,
  // including repeated paths and any selection made before opening the planner.
  function batches(files, { all = files, count = 2, mask = false } = {}) {
    if (!Number.isInteger(count) || count < 1 || count > 32) throw Error("choose 1 to 32 batches");
    const selected = new Set(files);
    if (selected.size !== files.length) throw Error("repeated file in selection");
    const aliases = mask ? maskedBoard(all).files : null;
    const queue = [];
    all.forEach((f, i) => {
      if (!selected.delete(f) || f.done) return;
      const lines = f.binary ? 0 : change(f);
      queue.push({ number: i + 1, path: mask ? aliases[i].path : f.path, binary: f.binary,
        lines, weight: Math.max(1, lines) });
    });
    if (selected.size) throw Error("file outside the review");
    if (!queue.length) throw Error("no pending files in this selection");
    queue.sort((a, b) => b.weight - a.weight || a.number - b.number);
    const groups = Array.from({length: Math.min(count, queue.length)}, (_, i) => ({
      number: i + 1, weight: 0, lines: 0, binary: 0, files: []
    }));
    for (const item of queue) {
      let pick = groups[0];
      for (const group of groups) {
        if (group.weight < pick.weight ||
            (group.weight === pick.weight && group.files.length < pick.files.length)) pick = group;
      }
      pick.files.push(item);
      pick.weight += item.weight;
      pick.lines += item.lines;
      if (item.binary) pick.binary++;
    }
    return { format: "diffquilt-batches/1", masked: !!mask, requested: count, count: groups.length,
      scope: files.length < all.length ? "filtered" : "board", groups };
  }

  function selectBatch(report, number) {
    const group = report.groups.find(g => g.number === number);
    if (!group) throw Error("choose a batch from 1 to " + report.count);
    return { ...report, groups: [group] };
  }

  function batchesMarkdown(report) {
    const lines = ["# Pending review", "", (report.scope === "filtered" ? "Filtered queue" : "Whole queue") +
      (report.masked ? " · masked" : "") + " · " + report.count + " " + (report.count === 1 ? "batch" : "batches"), "",
      "Weight is the number of changed text lines, with one unit for each binary or zero-line change.", ""];
    for (const group of report.groups) {
      lines.push("## Batch " + group.number, "", "Weight " + group.weight + " · " + group.lines +
        " text lines · " + group.binary + " binary", "");
      for (const row of group.files) lines.push("- [ ] <code>" + safe(row.path) + "</code> (" +
        (row.binary ? "binary" : row.lines + " changed lines") + ", file " + row.number + ")");
      lines.push("");
    }
    return lines.join("\n");
  }

  function coverageMarkdown(report) {
    const t = report.totals;
    const lines = ["### Directory review", "",
      (report.scope === "filtered" ? "Filtered selection" : "Entire review") +
      " · " + t.reviewed + "/" + t.files + " reviewed · " + t.pending + " pending", "",
      "| Directory | Reviewed | Pending | Pending lines | Pending binaries | Added | Removed |",
      "| --- | ---: | ---: | ---: | ---: | ---: | ---: |"];
    const row = (name, r) => "| " + name + " | " + r.reviewed + "/" + r.files + " | " +
      r.pending + " | " + r.pendingLines + " | " + r.pendingBinary + " | " + r.added + " | " + r.removed + " |";
    for (const r of report.groups) {
      const label = report.masked ? r.directory : r.directory ? r.directory + "/" : "./";
      lines.push(row("<code>" + safe(label) + "</code>", r));
    }
    lines.push(row("**Total**", t), "",
      "Pending lines count additions and deletions in unreviewed text files. Binary files are counted separately.");
    return lines.join("\n") + "\n";
  }

  function markdown(files, { title = "Review" } = {}) {
    const summary = Patch.stats(files);
    const lines = ["### " + safe(title), "",
      summary.done + "/" + summary.count + " reviewed · +" + summary.added + " −" + summary.removed, ""];
    for (const f of files) {
      const path = (f.before ? safe(f.before) + " → " : "") + safe(f.path);
      const info = [f.kind, f.binary ? "binary" : "+" + f.added + " −" + f.removed].join(", ");
      lines.push("- [" + (f.done ? "x" : " ") + "] <code>" + path + "</code> (" + info + ")" +
        (f.note.trim() ? " — " + safe(f.note.trim()) : ""));
    }
    return lines.join("\n") + "\n";
  }

  return { PAGE, colors, change, folder, basename, display, maskedBoard, palette, layout,
    measure, fit, poster, svg, scene, markdown, directory, coverage, coverageMarkdown, batches, selectBatch, batchesMarkdown };
});
