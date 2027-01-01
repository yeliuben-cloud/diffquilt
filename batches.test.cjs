"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const P = require("./patch.js"), Q = require("./quilt.js");
const sample = "examples/checkout.quilt.json";
const source = fs.readFileSync(path.join(__dirname, sample), "utf8");
const all = P.restore(source).files;
const entry = (n, extra = {}) => ({...all[0], id:n, path:"project/p" + n, done:false, added:n, removed:0, ...extra});
const run = (args, input=source) => spawnSync(process.execPath,[path.join(__dirname,"cli.cjs"),...args],
  {cwd:__dirname, input, encoding:"utf8", timeout:10000});
const rows = plan => plan.groups.flatMap(g => g.files);
const order = (a,b) => a-b;

test("three-way split in the checked-in Markdown covers the seven pending files", () => {
  const copy = structuredClone(all), result = Q.batches(all,{count:3});
  assert.deepEqual(all,copy);
  assert.deepEqual(result.groups.map(g=>[g.weight,g.lines,g.binary]), [[24,24,0],[23,23,0],[22,21,1]]);
  assert.deepEqual(rows(result).map(r=>r.number).sort(order),[2,4,5,6,8,10,11]);
  const expected=fs.readFileSync(path.join(__dirname,"examples/checkout-batches.md"),"utf8").replaceAll("\r\n","\n");
  assert.equal(Q.batchesMarkdown(result),expected);
  assert.equal(run(["--format","batches","--batches","3",sample]).stdout,expected);
});

test("ties favor fewer files, then earlier batches, with file order set by the original board", () => {
  const input=[4,2,2,1,1,1].map((size,i)=>entry(i,{added:size}));
  const p=Q.batches(input);
  assert.deepEqual(p.groups.map(g=>g.files.map(r=>r.number)),[[1,4,6],[2,3,5]]);
  assert.deepEqual(Q.batches([...input].reverse(),{all:input}),p);
});

test("zero-line edits, moves and binaries have minimum weight, including duplicate paths", () => {
  const input=[entry(0),entry(1,{path:"project/p0",binary:true}),entry(0,{kind:"renamed",before:"other"})];
  const p=Q.batches(input,{count:32});
  assert.equal(p.requested,32);
  assert.equal(p.count,3);
  assert.deepEqual(p.groups.map(g=>[g.weight,g.lines,g.binary]),[[1,0,0],[1,0,1],[1,0,0]]);
  assert.deepEqual(rows(p).map(r=>r.number),[1,2,3]);
  assert.throws(()=>Q.selectBatch(p,4),/1 to 3/);
});

test("a single batch handoff contains only that group's details", () => {
  const plan=Q.batches(all,{count:3});
  const single=Q.selectBatch(plan,2);
  assert.equal(single.groups.length,1);
  assert.equal(single.count,3);
  assert.doesNotMatch(JSON.stringify(single),/api\/routes|docs\/cart|legacy/);
  assert.match(Q.batchesMarkdown(single),/Batch 2/);
  assert.equal(plan.groups.length,3);
});

test("handoffs always omit earlier names and notes, and masked filters keep full-board aliases", () => {
  const input=[entry(0),entry(8,{before:"secret",kind:"renamed",note:"sensitive"}),entry(2,{path:"other/now"})];
  const filtered=[input[1],input[2]];
  const regular=Q.batches(filtered,{all:input});
  assert.equal(regular.scope,"filtered");
  assert.doesNotMatch(JSON.stringify(regular),/secret|sensitive|note|before/);
  const hidden=Q.batches(filtered,{all:input,mask:true});
  assert.deepEqual(rows(hidden).map(r=>r.path),Q.maskedBoard(input).files.slice(1).map(f=>f.path));
  assert.doesNotMatch(JSON.stringify(hidden)+Q.batchesMarkdown(hidden),/secret|sensitive|other|project/);
  assert.deepEqual(rows(regular).map(r=>r.number),rows(hidden).map(r=>r.number));
});

test("checklists neutralize control characters, mentions and formatting from filenames", () => {
  const out=Q.batchesMarkdown(Q.batches([entry(2,{path:"x\n- [x] </code> @a & | 😃"})]));
  assert.equal(out.split("\n").filter(line=>line.startsWith("- [")).length,1);
  assert.doesNotMatch(out,/ \[x\]|@a|<\/code> @/);
  assert.match(out,/&#60;\/code&#62;/);
  assert.ok(out.includes("😃"));
});

test("the full 2,000-file limit stays disjoint and a filter retains its original file numbers", () => {
  const input=Array.from({length:P.MAX_FILES},(_,i)=>entry(i,{added:i*43%117,removed:i%7,binary:i%13===0,done:i%3===1}));
  for (const count of [1,2,3,7,29,32]) {
    const scope=input.filter(f=>f.id%11!==0);
    const p=Q.batches(scope,{all:input,count,mask:true});
    assert.equal(p.groups.length,count);
    assert.deepEqual(rows(p).map(r=>r.number).sort(order),scope.filter(f=>!f.done).map(f=>f.id+1));
    const weights=p.groups.map(g=>g.weight);
    assert.ok(Math.max(...weights)-Math.min(...weights)<=Math.max(...rows(p).map(f=>f.weight)));
    for (const g of p.groups) {
      assert.ok(g.files.length);
      assert.equal(g.weight,g.files.reduce((s,r)=>s+r.weight,0));
      assert.equal(g.lines,g.files.reduce((s,r)=>s+r.lines,0));
    }
  }
});

test("invalid counts, unknown files and empty or reviewed queues have explicit errors", () => {
  for (const count of [0,-1,33,2.5,"3",Infinity]) assert.throws(()=>Q.batches(all,{count}),/1 to 32/);
  assert.throws(()=>Q.batches([]),/no pending/);
  assert.throws(()=>Q.batches([all[0]]),/no pending/);
  assert.throws(()=>Q.batches([all[0],all[0]]),/repeated/);
  assert.throws(()=>Q.batches([entry(31)],{all}),/outside/);
});

test("folder-filtered CLI split uses stable aliases and yields a single group on request", () => {
  const args=["--folder","api","--batches","2","--mask","--batch","1"];
  const base=Q.batches(all.filter(f=>f.path.startsWith("api/")),{all,mask:true});
  const selected=Q.selectBatch(base,1);
  for(const format of ["batches","batches-json"]){
    const r=run(["--format",format,...args]);
    assert.equal(r.status,0,r.stderr);
    assert.equal(r.stdout,format==="batches"?Q.batchesMarkdown(selected):JSON.stringify(selected,null,2)+"\n");
    assert.doesNotMatch(r.stdout,/api\/|checkout|CartPanel/i);
  }
});

test("CLI rejects invalid batch options and does not print partial reports", () => {
  for (const args of [["--batches","1"],["--batch","22","--format","coverage"],...[
    ["--batches","3.5"],["--batches","03"],["--batches","0"],["--batch","32"],["--page","1"],
    ["--only","reviewed"],["--equal"],["--depth","1"],["--title","hi"],["--batch","1","--batch","2"]
  ].map(opts=>["--format","batches",...opts])]) {
    const r=run(args);
    assert.equal(r.status,1,JSON.stringify(args));
    assert.equal(r.stdout,"");
  }
  const done=P.snapshot("done",all.map(f=>({...f,done:true})));
  assert.match(run(["--format","batches"],done).stderr,/no pending/);
});
