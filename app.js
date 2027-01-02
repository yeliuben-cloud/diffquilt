/* global QuiltPatch, Quilt, quiltDemo, words */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const P = QuiltPatch, Q = Quilt;
  const icons = {
    shield: "M12 3 4.5 6v5c0 5 3.6 8 7.5 10 3.9-2 7.5-5 7.5-10V6z M8.5 11.5l2.5 2.4 4.5-4.8",
    help: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M9 9a3 3 0 1 1 4.8 2.4Q12 12.5 12 14 M12 17h.01",
    language: "M3 5h11 M8.5 3v2 M6 9c1 3 3.5 5.5 6 7 M12 5c-.8 5.7-3.9 9.8-9 12 M13 21l4.2-11L22 21 M15 17h5",
    code: "M8 6 2 12l6 6 M16 6l6 6-6 6 M14 4l-4 16",
    clipboard: "M9 5H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3 M9 3h6v4H9z M8 12h8 M8 16h5",
    folder: "M2.5 18V5a1 1 0 0 1 1-1H9l2 3h8a1 1 0 0 1 1 1v2 M3 19l2-8h17l-2 8z",
    download: "M12 3v12 M7 10l5 5 5-5 M4 15v5h16v-5",
    down: "M6 9l6 6 6-6", back: "M15 6l-6 6 6 6", forward: "M9 6l6 6-6 6",
    edit: "M4 16 16.5 3.5a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L8 20l-5 1z M14.5 6l4 4",
    grid: "M3 3h9v10H3z M3 17h9v4H3z M16 3h5v5h-5z M16 12h5v9h-5z",
    list: "M9 6h12 M9 12h12 M9 18h12 M2 5l1.6 1.5L6 4 M2 11l1.6 1.5L6 10 M2 17l1.6 1.5L6 16",
    search: "M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M16 16l5 5",
    note: "M4 4h16v11l-5 5H4z M14 20v-6h6 M8 9h8 M8 13h3",
    check: "M4 12l5 5L20 6", x: "M6 6l12 12 M18 6 6 18",
    drop: "M4 8V4h4 M16 4h4v4 M20 16v4h-4 M8 20H4v-4 M12 8v8 M8 12h8",
    file: "M5 3h9l5 5v13H5z M14 3v6h5", image: "M3 4h18v16H3z M3 16l5-5 4 4 3-3 6 6 M15 8h.01",
    vector: "M12 3 3 12l9 9 9-9z M8 12h8 M12 8v8",
    save: "M4 4h13l3 3v13H4z M8 4v6h8V4 M8 20v-6h8v6"
  };
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  function icon(type) {
    const el = node("i");
    el.setAttribute("aria-hidden", "true");
    // Only constants from the icon set enter this markup.
    el.innerHTML = '<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="' + icons[type] + '"/></svg>';
    return el;
  }
  document.querySelectorAll("[data-icon]").forEach(el => el.replaceWith(icon(el.dataset.icon)));
  const dialog = $("dialog"), content = $("content");
  let lang = /^zh/i.test(navigator.language) ? "zh" : "en";
  const t = key => words[lang][key];
  const txt = (id, text) => { $(id).textContent = text; };
  const sizeText = n => n + " " + t(n === 1 ? "file" : "files");
  const rawLabel = f => Q.display(f.path) + " · " + t(f.kind) + (f.binary || Q.change(f) ? " · " + delta(f) : "");
  const delta = f => f.binary ? t("binary") : Q.change(f) === 0 ? t(f.kind) : "+" + f.added + "  −" + f.removed;
  let files = [], title, demo, inks, selected, filtered, visible;
  let equal = false, page = 0, folder = null, changed = false, toastTimer;
  let pinned = null, requestedBatches = 2;
  let maskExports = false, folderDepth = 1, reportDepth = 1;
  let tileRefs = new Map(), rowRefs = new Map();

  function button(text, fn, cls = "") {
    const b = node("button", cls, text);
    b.type = "button";
    b.onclick = fn;
    return b;
  }
  const label = (el, text) => { el.title = text; el.setAttribute("aria-label", text); };
  const pressed = (el, active) => el.setAttribute("aria-pressed", String(active));
  function swatch(key) {
    const el = node("span", "swatch");
    el.style.backgroundColor = Q.colors[inks.get(key)][0];
    return el;
  }
  function notify(msg) {
    clearTimeout(toastTimer);
    txt("notice", msg);
    $("notice").hidden = false;
    toastTimer = setTimeout(() => { $("notice").hidden = true; }, 3900);
  }
  function error(err) {
    const code = Object.hasOwn(words.en, err?.message) ? err.message : "failed";
    const message = t(code);
    if (!dialog.open) return notify(message);
    txt("formError", message);
    $("formError").hidden = false;
  }
  function show(heading, ...children) {
    txt("dialogTitle", heading);
    $("formError").hidden = true;
    content.replaceChildren(...children);
    if (!dialog.open) dialog.showModal();
    (content.querySelector("textarea, input") || $("close")).focus();
  }
  $("close").onclick = () => dialog.close();
  dialog.onclick = e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.x || e.clientY < r.y || e.clientX > r.right || e.clientY > r.bottom) dialog.close();
  };
  dialog.addEventListener("close", () => { if (!dialog.open) content.replaceChildren(); });

  function translate() {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
    document.title = "DiffQuilt · " + t("map");
    document.querySelectorAll("[data-i]").forEach(el => { el.textContent = t(el.dataset.i); });
    document.querySelectorAll("[data-label]").forEach(el => label(el, t(el.dataset.label)));
    $("language").querySelector("span").textContent = lang === "en" ? "简体中文" : "English";
    label($("help"), t("help"));
    $("query").placeholder = t("filter");
    $("inspector").setAttribute("aria-label", lang === "en" ? "Selected file" : "所选文件");
  }
  function matches(f) {
    switch ($("status").value) {
      case "todo": return !f.done;
      case "done": return f.done;
      case "notes": return !!f.note.trim();
      default: return true;
    }
  }
  function updateSelection(id, scroll = false) {
    selected = id;
    for (const [key, tile] of tileRefs) {
      tile.classList.toggle("selected", key === id);
      pressed(tile, key === id);
    }
    for (const [key, el] of rowRefs) {
      el.classList.toggle("active", key === id);
      pressed(el.querySelector("button"), key === id);
    }
    const f = files[id];
    $("inspector").hidden = !f;
    if (!f) return;
    txt("fileKind", [t(f.kind), f.binary ? t("binary") : f.hunks + " " + t(f.hunks === 1 ? "hunk" : "hunks"),
      ...(Q.change(f) ? [delta(f)] : [])].join("   ·   "));
    txt("path", Q.display(f.path));
    txt("prevPath", [f.before && t("from") + " " + Q.display(f.before), f.note].filter(Boolean).join("\n"));
    $("note").querySelector("span").textContent = t(f.note ? "editNote" : "note");
    $("toggle").querySelector("span").textContent = t(f.done ? "undo" : "mark");
    if (scroll && rowRefs.has(id)) {
      // Only scroll the list. A tile tap must not move the document on mobile.
      const list = $("rows"), row = rowRefs.get(id).getBoundingClientRect();
      const box = list.getBoundingClientRect();
      if (row.top < box.top) list.scrollTop += row.top - box.top;
      else if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
    }
  }
  function syncHover(el, other, id) {
    el.onmouseenter = () => other.get(id)?.classList.add("hover");
    el.onmouseleave = () => other.get(id)?.classList.remove("hover");
  }
  function drawMap() {
    const map = $("map"), w = map.clientWidth, h = map.clientHeight;
    if (!w || !h) return;
    const focused = document.activeElement?.dataset.tile;
    tileRefs.clear();
    map.replaceChildren();
    if (!visible.length) {
      const empty = node("div", "empty", t("empty"));
      empty.append(button(t("reset"), clear));
      map.append(empty);
      return;
    }
    const gap = parseInt(getComputedStyle(map).getPropertyValue("--gap"), 10);
    for (const { file: f, x, y, w: bw, h: bh, bg, fg } of Q.layout(visible, w, h, { equal, inks })) {
      const b = button("", () => updateSelection(f.id, true), "tile");
      b.dataset.tile = f.id;
      const style = b.style;
      style.left = x + gap + "px";
      style.top = y + gap + "px";
      style.width = Math.max(1, bw - gap * 2) + "px";
      style.height = Math.max(1, bh - gap * 2) + "px";
      style.setProperty("--bg-tile", bg);
      style.setProperty("--fg-tile", fg);
      const name = Q.basename(f.path), dir = f.path.slice(0, -name.length) || "./";
      const inset = Math.max(4, Math.round(Math.min(20, bw / 11, bh / 8)));
      const available = bw - 2 * (gap + inset);
      const size = Math.floor(Math.max(11, Math.min(27, bw / 7.5, bh / 4.7,
        available / Math.max(1, Q.measure(name) * 0.96))));
      style.setProperty("--size", size + "px");
      style.setProperty("--inset", inset + "px");
      const tag = node("span", "tag");
      tag.append(node("span", "", Q.display(dir)));
      if (f.note && !f.done) tag.append(icon("note"));
      b.append(tag, node("b", "", Q.display(name)), node("span", "delta", delta(f)));
      b.classList.toggle("slim", bh < 86 || bw < 70);
      b.classList.toggle("tiny", bh < 57 || bw < 54);
      if (f.done) {
        b.classList.add("reviewed");
        const tick = node("span", "tick");
        tick.append(icon("check"));
        b.append(tick);
      }
      label(b, rawLabel(f) + " · " + t(f.done ? "done" : "todo"));
      b.addEventListener("keydown", e => {
        if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
        if (e.key === " ") { e.preventDefault(); toggle(f, "tile"); }
        else if (e.key.toLowerCase() === "n") { updateSelection(f.id); editNote(); }
      });
      syncHover(b, rowRefs, f.id);
      b.classList.toggle("selected", selected === f.id);
      pressed(b, selected === f.id);
      tileRefs.set(f.id, b);
      map.append(b);
    }
    if (focused !== undefined) tileRefs.get(Number(focused))?.focus({ preventScroll: true });
  }
  function renderRows() {
    const list = $("rows"), top = list.scrollTop;
    rowRefs.clear();
    list.replaceChildren();
    if (!visible.length) list.append(node("div", "empty", t("empty")));
    for (const f of visible) {
      const row = node("div", f.done ? "row done" : "row");
      const checkbox = node("input");
      checkbox.type = "checkbox";
      checkbox.checked = f.done;
      label(checkbox, t(f.done ? "undo" : "mark") + " · " + Q.display(f.path));
      checkbox.onchange = () => toggle(f, "checkbox");
      const pick = button("", () => updateSelection(f.id));
      label(pick, rawLabel(f));
      pick.append(swatch(Q.folder(f.path)), node("span", "row-name", Q.display(Q.basename(f.path))));
      if (f.note) pick.append(icon("note"));
      const d = node("span", "delta");
      if (f.binary || !Q.change(f)) d.textContent = delta(f);
      else {
        if (f.added) d.append(node("span", "add", "+" + f.added));
        if (f.removed) d.append(node("span", "del", "−" + f.removed));
      }
      pick.append(d);
      row.append(checkbox, pick);
      rowRefs.set(f.id, row);
      syncHover(row, tileRefs, f.id);
      list.append(row);
    }
    list.scrollTop = top;
  }
  function renderLegend() {
    const legend = $("legend"), scroll = legend.scrollTop;
    legend.replaceChildren();
    if (pinned) {
      const b = button("", () => { pinned = null; refilter(); });
      b.append(node("span", "", t("batch") + " " + pinned.number), icon("x"));
      label(b, t("reset") + " · " + t("batch") + " " + pinned.number);
      pressed(b, true);
      legend.append(b);
    }
    if (folder !== null && folderDepth !== 1) {
      const b = button("", () => { folder = null; folderDepth = 1; refilter(); });
      b.append(node("span", "", (Q.display(folder) || ".") + "/"), icon("x"));
      label(b, t("reset") + " · " + (Q.display(folder) || "./"));
      pressed(b, true);
      legend.append(b);
      return;
    }
    const keys = new Set(visible.map(f => Q.folder(f.path)));
    if (folder !== null) keys.add(folder);
    for (const key of keys) {
      const b = button("", () => { folder = folder === key ? null : key; folderDepth = 1; refilter(); });
      b.append(swatch(key), node("span", "", Q.display(key) || t("root")));
      label(b, (folder === key ? t("reset") : t("filter")) + " " + (Q.display(key) || "./"));
      pressed(b, folder === key);
      legend.append(b);
    }
    legend.scrollTop = scroll;
  }
  function render() {
    const q = $("query").value.trim().toLowerCase();
    filtered = files.filter(f => (!pinned || pinned.ids.has(f.id)) && (folder === null || folder === Q.directory(f.path, folderDepth)) &&
      (Q.display(f.path).toLowerCase().includes(q) || (f.before && Q.display(f.before).toLowerCase().includes(q))) && matches(f));
    const total = Math.ceil(filtered.length / Q.PAGE);
    page = Math.max(0, Math.min(page, total - 1));
    visible = filtered.slice(page * Q.PAGE, (page + 1) * Q.PAGE);
    if (!visible.some(f => f.id === selected)) selected = visible[0]?.id;
    txt("title", Q.display(title));
    $("title").title = Q.display(title);
    $("sample").hidden = !demo;
    const s = P.stats(files), stats = $("stats"), first = node("span");
    first.append(icon("file"), sizeText(s.count));
    stats.replaceChildren(first, node("span", "sep"), node("span", "delta add", "+" + s.added),
      node("span", "delta del", "−" + s.removed));
    const moved = files.filter(f => f.kind === "renamed").length, binary = files.filter(f => f.binary).length;
    if (moved || binary) stats.append(node("span", "sep"));
    if (moved) stats.append(node("span", "", moved + " " + t("renameCount")));
    if (binary) stats.append(node("span", "", binary + " " + t("binaryCount")));
    txt("progressText", s.done + "/" + s.count + " " + t("complete"));
    $("progress").max = s.count;
    $("progress").value = s.done;
    txt("showing", t("showing") + " " + visible.length + " " + t("of") + " " + sizeText(filtered.length));
    $("coverageView").disabled = !filtered.length;
    $("reset").disabled = !pinned && !q && $("status").value === "any" && folder === null;
    $("pager").hidden = total <= 1;
    txt("number", page + 1 + " / " + total);
    $("previous").disabled = page === 0;
    $("next").disabled = page + 1 >= total;
    pressed($("weighted"), !equal);
    pressed($("equal"), equal);
    renderLegend();
    renderRows();
    drawMap();
    updateSelection(selected);
  }
  function refilter() { page = 0; $("rows").scrollTop = 0; render(); }
  function clear() { pinned = null; folder = null; folderDepth = 1; $("query").value = ""; $("status").value = "any"; refilter(); }
  function toggle(f, focus) {
    f.done = !f.done;
    changed = true;
    selected = f.id;
    render();
    if (focus === "tile") tileRefs.get(selected)?.focus({ preventScroll: true });
    if (focus === "checkbox") rowRefs.get(selected)?.querySelector("input").focus({ preventScroll: true });
  }
  $("query").oninput = refilter;
  $("status").onchange = refilter;
  $("previous").onclick = () => { page--; $("rows").scrollTop = 0; render(); };
  $("next").onclick = () => { page++; $("rows").scrollTop = 0; render(); };
  $("weighted").onclick = () => { equal = false; render(); };
  $("equal").onclick = () => { equal = true; render(); };
  $("reset").onclick = clear;
  $("toggle").onclick = () => toggle(files[selected]);
  $("language").onclick = () => {
    const defaultDemoName = demo && title === t("sampleTitle");
    lang = lang === "en" ? "zh" : "en";
    if (defaultDemoName) title = t("sampleTitle");
    translate();
    render();
  };
  function load(board, sample = false) {
    const commit = () => {
      if (dialog.open) dialog.close();
      ({ files, title } = board);
      demo = sample;
      inks = Q.palette(files);
      selected = files[0].id;
      changed = false;
      clear();
    };
    if (changed) {
      show(t("replace"), node("p", "", t("lose")), button(t("proceed"), commit, "primary"),
        button(t("cancel"), () => dialog.close()));
    } else commit();
  }
  const loadDemo = () => load({ title: t("sampleTitle"), files: P.parse(quiltDemo) }, true);
  const baseTitle = s => s.replace(/\.(diff|patch|txt)$/i, "").trim().slice(0, 90) || t("board");
  function importText(text, name = "") {
    try {
      const s = text.trimStart();
      load(s.startsWith("{") ? P.restore(s) : { title: baseTitle(name), files: P.parse(text) });
    } catch (e) { error(e); }
  }
  async function openFile(list) {
    if (list.length !== 1) return notify(t("one"));
    const file = list[0];
    if (file.size > P.MAX_BYTES) return notify(t("too-large"));
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      importText(text, file.name);
    } catch (e) { notify(t(e instanceof TypeError ? "decode" : "failed")); }
  }
  $("open").onclick = () => $("file").click();
  $("file").onchange = e => { openFile(e.target.files); e.target.value = ""; };
  function previewReturn(returned) {
    const report = P.reconcile({ title, files }, returned);
    const { counts: c, rows } = report;
    const totals = node("div", "coverage-totals");
    totals.append(node("strong", "", t("mergeUpdates") + " " + c.updates + " · " + t("mergeConflicts") + " " + c.conflicts),
      node("div", "", t("mergeComplete") + " " + c.completed + " · " + t("mergeNote") + " " + c.notes +
        " · " + t("mergeSame") + " " + c.unchanged));
    const list = node("div", "coverage-list");
    let shown = 0;
    const more = button(t("mergeMore"), append);
    function append() {
      for (const r of rows.slice(shown, shown + 40)) {
        const incoming = returned.files[r.returned - 1];
        const item = node("div", "coverage-group merge-" + r.status);
        const status = r.reason ? t("reason_" + r.reason) : r.status === "unchanged" ? t("mergeSame") :
          [r.complete && t("mergeComplete"), r.note && t("mergeNote")].filter(Boolean).join(" · ");
        item.append(node("strong", "", "#" + r.returned + " " + Q.display(incoming.path)), node("b", "", status));
        if (r.reason === "note")
          item.append(node("small", "", t("mergeLocal") + " " + files[r.original - 1].note));
        if (r.note || r.reason === "note")
          item.append(node("small", "", t("mergeReturning") + " " + incoming.note));
        list.append(item);
      }
      shown = Math.min(shown + 40, rows.length);
      more.hidden = shown >= rows.length;
      if (!more.hidden) list.append(more);
    }
    append();
    const check = node("input"), label = node("label", "mask");
    check.type = "checkbox";
    label.append(check, node("span", "", t("mergeConfirm")));
    const skip = node("input"), skipLabel = node("label", "mask");
    skip.type = "checkbox";
    skipLabel.append(skip, node("span", "", t("mergeSkip")));
    const apply = button(t("mergeApply"), () => {
      if (!check.checked || !c.updates || (c.conflicts && !skip.checked)) return;
      try {
        const merged = P.restore(P.mergedSnapshot(report, skip.checked));
        files = merged.files;
        changed = true;
        dialog.close();
        clear();
        notify(t("mergeApplied"));
      } catch (e) { error(e); }
    }, "primary");
    apply.disabled = true;
    check.onchange = skip.onchange = () => {
      apply.disabled = !check.checked || !c.updates || !!(c.conflicts && !skip.checked);
    };
    const controls = node("div", "coverage-actions");
    controls.append(button(t("cancel"), () => dialog.close()), apply);
    show(t("mergeTitle"), totals, node("p", "", t("mergeInfo")), list,
      ...(c.updates ? [label, ...(c.conflicts ? [skipLabel] : [])] : []), controls);
  }
  $("merge").onclick = () => $("returned").click();
  $("returned").onchange = async event => {
    const [file] = event.target.files;
    event.target.value = "";
    if (!file) return;
    if (file.size > P.MAX_BYTES) return notify(t("too-large"));
    const base = files;
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      if (base !== files || dialog.open) return notify(t("mergeRetry"));
      previewReturn(P.restore(text));
    } catch (e) { error(e instanceof TypeError ? Error("decode") : e); }
  };
  $("loadDemo").onclick = loadDemo;
  $("paste").onclick = () => {
    const input = node("textarea");
    label(input, t("paste"));
    input.spellcheck = false;
    input.placeholder = "diff --git a/example.js b/example.js …";
    show(t("paste"), node("p", "", t("pasteHint")), input, button(t("make"), () => importText(input.value), "primary"));
  };
  document.addEventListener("paste", e => {
    if (dialog.open || e.target.matches("input,textarea,select")) return;
    const text = e.clipboardData.getData("text/plain");
    if (text) { e.preventDefault(); importText(text); }
  });
  document.addEventListener("dragover", e => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    if (!dialog.open) $("drag").hidden = false;
  });
  document.addEventListener("dragleave", e => { if (!e.relatedTarget) $("drag").hidden = true; });
  document.addEventListener("drop", e => {
    e.preventDefault();
    $("drag").hidden = true;
    if (!dialog.open) openFile(e.dataTransfer.files);
  });
  $("rename").onclick = () => {
    const input = node("input");
    input.value = title;
    input.maxLength = 90;
    label(input, t("nameHint"));
    const save = () => {
      if (!input.value.trim()) return error(Error("titleError"));
      title = input.value.trim();
      changed = true;
      dialog.close();
      render();
    };
    input.onkeydown = e => { if (e.key === "Enter" && !e.isComposing) save(); };
    show(t("rename"), input, button(t("save"), save, "primary"));
    input.select();
  };
  function editNote() {
    const f = files[selected], input = node("textarea");
    input.value = f.note;
    input.maxLength = P.MAX_NOTE;
    input.placeholder = t("comment");
    label(input, t("editNote"));
    show(t(f.note ? "editNote" : "note"), node("p", "", Q.display(f.path)), input, node("p", "", t("noteHint")),
      button(t("save"), () => { f.note = input.value.trim(); changed = true; dialog.close(); render(); }, "primary"));
  }
  $("note").onclick = editNote;
  $("help").onclick = () => show(t("help"), node("p", "", t("guide1")),
    node("code", "", "git diff --no-color --output=work.diff\ngit diff --cached --no-color --output=staged.diff"),
    ...["guide2", "guide3", "guide4", "guide5"].map(key => node("p", "", t(key))));

  function saveFile(blob, extension, exportTitle) {
    const a = node("a");
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = "diffquilt-" + (exportTitle.replace(/[^\p{Letter}\p{Number}_-]+/gu, "-").slice(0, 60) || "review") + extension;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    dialog.close();
    notify(t("saved"));
  }
  async function makePNG(svg) {
    const image = new Image(), url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    try {
      image.src = url;
      await image.decode();
      const canvas = node("canvas");
      canvas.width = image.naturalWidth * 2;
      canvas.height = image.naturalHeight * 2;
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      const png = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!png) throw Error("imageError");
      return png;
    } finally { URL.revokeObjectURL(url); }
  }
  function chooseCheckpoint() {
    const picker=node("input");
    picker.type="file";
    picker.accept=".json";
    picker.hidden=true;
    const choose=button(t("earlierBoard"),()=>picker.click(),"primary");
    picker.onchange=async()=>{
      const [file]=picker.files;
      picker.value="";
      if(!file) return;
      if(file.size>P.MAX_BYTES) return error(Error("too-large"));
      const base=files;
      choose.disabled=true;
      try {
        const data=new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
        if (!dialog.open || !choose.isConnected || base!==files) return;
        const earlier=P.restore(data);
        showProgress(earlier,P.progress(earlier,{files}));
      } catch(e) {
        if (choose.isConnected) error(e instanceof TypeError ? Error("decode") : e);
      } finally { choose.disabled=false; }
    };
    show(t("checkpoint"),node("p","",t("checkpointHelp")),choose,picker);
    choose.focus();
  }

  function showProgress(earlier,report) {
    const {before,after,counts:c,events}=report;
    const status=k=>t("cp_"+k);
    const totals=node("div","coverage-totals");
    const count=board=>board.reviewed+"/"+board.files;
    const line=keys=>keys.map(k=>status(k)+" "+c[k]).join(" · ");
    totals.append(node("strong","",t("done")+" "+count(before)+" → "+count(after)),
      node("div","",line(["compared","completed","reopened"])),
      node("div","",line(["noteAdded","noteEdited","noteCleared"])),
      node("div","",line(["added","removed","metadata"])));
    const list=node("div","coverage-list"), controls=node("div","coverage-actions");
    const more=button(t("mergeMore"),append);
    let end=0;
    function append(){
      for (const e of events.slice(end,end+40)){
        const f=e.after ? files[e.after-1] : earlier.files[e.before-1];
        const item=node("div","coverage-group");
        const ids="#"+(e.before??"–")+" → #"+(e.after??"–");
        const changes=[e.status,e.note].filter(Boolean).map(status).join(" · ");
        item.append(node("strong","",ids),node("b","",changes));
        if (!maskExports) item.append(node("small","",Q.display(f.path)));
        list.append(item);
      }
      end+=40;
      more.hidden=end>=events.length;
      if (!more.hidden) list.append(more);
    }
    append();
    if(!events.length) list.append(node("p","",t("mergeSame")));
    function save(json){
      const data=json ? JSON.stringify(report,null,2)+"\n" : P.progressMarkdown(report);
      saveFile(new Blob([data],{type:json?"application/json":"text/markdown;charset=utf-8"}),
        json?".json":".md","progress");
    }
    controls.append(button(t("earlierBoard"),chooseCheckpoint),button("Markdown",()=>save(false)),
      button("JSON",()=>save(true),"primary"));
    show(t("checkpoint"),totals,node("p","",t("checkpointHelp")),list,controls);
  }

  function showBatches() {
    const settings = node("div", "coverage-settings");
    const count = node("select"), scope = node("select"), hide = node("input");
    for (let i = 1; i <= 32; i++) count.append(new Option(String(i), String(i)));
    count.value = String(requestedBatches);
    hide.type = "checkbox";
    hide.checked = maskExports;
    const number = node("label", "", t("batchCount")), mask = node("label", "mask");
    number.append(count);
    mask.append(hide, node("span", "", t("batchMask")));
    settings.append(number, mask);
    const headline = node("div", "coverage-totals");
    headline.setAttribute("aria-live", "polite");
    const details = node("p"), list = node("div", "coverage-list"), actions = node("div", "coverage-actions");
    const scopeLabel = node("label", "batch-scope", t("batchScope"));
    scopeLabel.append(scope);
    let report;
    function save(json) {
      const part = Number(scope.value);
      const data = part ? Q.selectBatch(report, part) : report;
      const text = json ? JSON.stringify(data, null, 2) + "\n" : Q.batchesMarkdown(data);
      saveFile(new Blob([text], { type: (json ? "application/json" : "text/markdown") + ";charset=utf-8" }),
        json ? ".json" : ".md", part ? "batch-" + part : "batches");
    }
    actions.append(button(t("saveProgress"), () => save(false), "primary"), button(t("saveTotals"), () => save(true)));
    function refresh() {
      const changedCount = Number(count.value) !== requestedBatches;
      requestedBatches = Number(count.value);
      maskExports = hide.checked;
      report = Q.batches(filtered, { all: files, count: requestedBatches, mask: maskExports });
      const total = report.groups.reduce((sum, g) => sum + g.files.length, 0);
      headline.replaceChildren(node("small", "", t(report.scope === "board" ? "all" : "filtered")),
        node("strong", "", t("todo") + " " + total + " · " + t("batchCount") + " " + report.count));
      if (report.count < requestedBatches) headline.append(node("span", "", t("batchCapped")));
      details.textContent = t("batchGuide") + (maskExports ? " " + t("batchPrivate") : "");
      const selection = changedCount ? "0" : scope.value || "0";
      scope.replaceChildren(new Option(t("batchAll"), "0"));
      list.replaceChildren();
      const largest = Math.max(...report.groups.map(g => g.weight));
      for (const g of report.groups) {
        const name = t("batch") + " " + g.number;
        scope.append(new Option(name, String(g.number)));
        const item = maskExports ? node("div", "coverage-group") : button("", () => {
          // Freeze membership even as checkboxes change. Reopen filters to leave the batch.
          pinned = { number: g.number, ids: new Set(g.files.map(row => row.number - 1)) };
          folder = null;
          folderDepth = 1;
          $("query").value = "";
          $("status").value = "any";
          dialog.close();
          refilter();
          $("query").focus({ preventScroll: true });
        }, "coverage-group");
        const meter = node("progress");
        meter.max = largest;
        meter.value = g.weight;
        meter.setAttribute("aria-hidden", "true");
        const info = sizeText(g.files.length) + " · " + t("batchWeight") + " " + g.weight + " · " +
          g.binary + " " + t("binaryCount");
        const names = g.files.slice(0, 4).map(f => Q.display(f.path)).join(" · ") +
          (g.files.length > 4 ? " … +" + (g.files.length - 4) : "");
        item.append(node("strong", "", name), node("span", "", info), meter, node("small", "batch-preview", names));
        if (!maskExports) label(item, t("batchOpen") + " " + g.number + " · " + info);
        list.append(item);
      }
      scope.value = selection;
      list.scrollTop = 0;
    }
    count.onchange = hide.onchange = refresh;
    refresh();
    show(t("split"), settings, headline, details, list, scopeLabel, actions);
    count.focus();
  }

  // Aggregate the current filter, independently of the 24-tile map page.
  function showCoverage() {
    const settings = node("div", "coverage-settings");
    const level = node("select");
    label(level, t("depth"));
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, "full"]) {
      const option = node("option", "", n === "full" ? t("fullDepth") : String(n));
      option.value = String(n);
      level.append(option);
    }
    level.value = String(reportDepth);
    const depthLabel = node("label", "", t("depth"));
    depthLabel.append(level);
    const hide = node("input");
    hide.type = "checkbox";
    hide.checked = maskExports;
    const maskLabel = node("label", "mask");
    maskLabel.append(hide, node("span", "", t("coverMask")));
    settings.append(depthLabel, maskLabel);
    const headline = node("div", "coverage-totals");
    const details = node("p"), list = node("div", "coverage-list"), actions = node("div", "coverage-actions");
    headline.setAttribute("aria-live", "polite");
    let report;
    const save = json => {
      const data = json ? JSON.stringify(report, null, 2) + "\n" : Q.coverageMarkdown(report);
      const mime = json ? "application/json" : "text/markdown";
      saveFile(new Blob([data], { type: mime + ";charset=utf-8" }), json ? ".json" : ".md", "coverage");
    };
    actions.append(button(t("saveProgress"), () => save(false), "primary"), button(t("saveTotals"), () => save(true)));
    if (filtered.some(f => !f.done)) actions.prepend(button(t("split"), showBatches));
    function refresh() {
      reportDepth = level.value === "full" ? "full" : Number(level.value);
      maskExports = hide.checked;
      report = Q.coverage(filtered, { all: files, depth: reportDepth, mask: maskExports });
      const c = report.totals;
      const progress = r => r.reviewed + "/" + r.files + " " + t("complete") + " · " + t("todo") + " " + r.pending;
      const workload = r => r.pendingLines + " " + t(r.pendingLines === 1 ? "oneLine" : "pendingLines") +
        " · " + r.pendingBinary + " " + t(r.pendingBinary === 1 ? "oneBinary" : "pendingBinary");
      headline.replaceChildren(node("small", "", t(report.scope === "filtered" ? "filtered" : "all")),
        node("strong", "", progress(c)), node("span", "", workload(c)));
      details.textContent = t(maskExports ? "coverMasked" : "coverInfo");
      list.replaceChildren();
      let start = 0;
      const more = button(t("moreFolders"), append, "more-groups");
      function append() {
        more.remove();
        for (const row of report.groups.slice(start, start + 40)) {
          const name = maskExports ? row.directory : row.directory ? Q.display(row.directory) + "/" : "./";
          const item = maskExports ? node("div", "coverage-group") : button("", () => {
            folder = row.directory;
            folderDepth = reportDepth;
            dialog.close();
            refilter();
            $("query").focus({ preventScroll: true });
          }, "coverage-group");
          const meter = node("progress");
          meter.max = row.files; meter.value = row.reviewed;
          // The same count is already present in the group's accessible text.
          meter.setAttribute("aria-hidden", "true");
          if (!maskExports) label(item, name + " · " + progress(row) + " · " + workload(row));
          item.append(node("strong", "", name), node("span", "", progress(row)), meter, node("small", "", workload(row)));
          list.append(item);
        }
        start += 40;
        if (start < report.groups.length) list.append(more);
      }
      append();
      list.scrollTop = 0;
    }
    level.onchange = hide.onchange = refresh;
    refresh();
    show(t("coverage"), settings, headline, details, list, actions);
  }
  $("coverageView").onclick = showCoverage;

  $("export").onclick = () => {
    const pages = Math.ceil(filtered.length / Q.PAGE);
    const pageText = pages > 1 ? (page + 1) + "/" + pages : "";
    const privacy = node("p", "privacy");
    privacy.id = "exportInfo";
    privacy.setAttribute("aria-live", "polite");
    const mask = node("input");
    mask.type = "checkbox";
    mask.checked = maskExports;
    mask.setAttribute("aria-describedby", privacy.id);
    const control = node("label", "mask");
    control.append(mask, node("span", "", t("mask")));
    const actions = node("div", "choices");
    const suffix = pages > 1 ? "-p" + (page + 1) : "";
    const vectorScope = t("visible") + " · " + sizeText(visible.length) + " · ";
    function choice(kind, image, description, fn, enabled = true) {
      const b = button("", async () => {
        try { await fn(); } catch (e) { error(kind === "bitmap" ? Error("imageError") : e); }
      }, "choice");
      b.disabled = !enabled;
      const text = node("span", "", t(kind));
      text.append(node("small", "", description));
      b.append(icon(image), text);
      return b;
    }
    function renderChoices() {
      maskExports = mask.checked;
      const board = maskExports ? Q.maskedBoard(files) : { title, files };
      const pick = f => board.files[f.id];
      const tiles = visible.map(pick), matches = filtered.map(pick);
      const options = { title: board.title, equal, inks: maskExports ? Q.palette(board.files) : inks, page: pageText };
      const download = (data, ext, type) => saveFile(new Blob([data], { type }), ext, board.title);
      privacy.textContent = t(maskExports ? "maskedInfo" : "privacy");
      actions.replaceChildren(
        choice("excal", "vector", vectorScope + t("editable"),
          () => download(Q.scene(tiles, options), suffix + ".excalidraw", "application/json"), tiles.length),
        choice("vector", "grid", vectorScope + t("scalable"),
          () => download(Q.svg(tiles, options), suffix + ".svg", "image/svg+xml"), tiles.length),
        choice("bitmap", "image", vectorScope + "2800 × 1828",
          async () => saveFile(await makePNG(Q.svg(tiles, options)), suffix + ".png", board.title), tiles.length),
        choice("md", "list", t("filtered") + " · " + sizeText(matches.length) + " · " + t(maskExports ? "noNotes" : "hasNotes"),
          () => download(Q.markdown(matches, options), ".md", "text/markdown"), matches.length),
        choice("split", "list", t("splitHint") + " · " + sizeText(matches.filter(f => !f.done).length),
          showBatches, matches.some(f => !f.done)),
        choice("checkpoint", "list", t("checkpointHint"), chooseCheckpoint),
        choice("coverage", "folder", t("coverageHint") + " · " + sizeText(matches.length),
          showCoverage, matches.length),
        ...(matches.length > 0 && matches.length < board.files.length ? [
          choice("subset", "save", t("filtered") + " · " + sizeText(matches.length) + " · " + t(maskExports ? "noNotes" : "hasNotes"),
            () => download(P.snapshot(board.title, matches), "-subset.quilt.json", "application/json"))
        ] : []),
        choice("state", "save", t("all") + " · " + sizeText(board.files.length) + " · " + t(maskExports ? "noNotes" : "resume"),
          () => download(P.snapshot(board.title, board.files), ".quilt.json", "application/json"))
      );
    }
    mask.onchange = renderChoices;
    renderChoices();
    show(t("share"), control, privacy, actions);
  };

  translate();
  loadDemo();
  new ResizeObserver(drawMap).observe($("map"));
})();
