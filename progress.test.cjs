"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"), path=require("node:path");
const {spawnSync}=require("node:child_process");
const P=require("./patch.js");
const read=name=>fs.readFileSync(path.join(__dirname,"examples",name+".quilt.json"),"utf8");
const board=name=>P.restore(read(name));
const cli=(args,input="")=>spawnSync(process.execPath,["cli.cjs",...args],{cwd:__dirname,input,encoding:"utf8"});
const files=["--since","examples/earlier.quilt.json","--format"];
test("the checkpoint example explains a net increase of one with three separate transitions",()=>{
  const a=board("earlier"),b=board("checkout");
  const prev=JSON.stringify([a,b]);
  const report=P.progress(a,b);
  assert.deepEqual(report.counts,{compared:11,completed:2,reopened:1,added:0,removed:0,
    metadata:0,noteAdded:1,noteEdited:1,noteCleared:1});
  assert.equal(report.sameScope,true);
  assert.equal(report.events.length,6);
  assert.equal(P.progressMarkdown(report),fs.readFileSync(path.join(__dirname,"examples/progress.md"),"utf8").replace(/\r\n/g,"\n"));
  assert.equal(JSON.stringify([a,b]),prev);
  assert.equal(report.after.reviewed-report.before.reviewed,1);
});
test("exports never embed titles, paths, previous names or notes even with a note and review event together",()=>{
  const a=board("checkout"),b=board("checkout");
  b.files[3].done=true;
  b.files[3].note="PLAIN_PRIVATE";
  const report=P.progress(a,b);
  assert.deepEqual(report.events,[{before:4,after:4,status:"completed",note:"noteEdited"}]);
  const out=P.progressMarkdown(report)+JSON.stringify(report);
  assert.doesNotMatch(out,/checkout|PLAIN_PRIVATE|orders\.ts|web\/|cart is empty/i);
});
test("changed file metadata never contributes completions or note changes",()=>{
  for (const [field,value] of Object.entries({kind:"renamed",before:"private",binary:true,added:543,removed:442,hunks:773})){
    const a=board("checkout"),b=board("checkout");
    Object.assign(b.files[1],{[field]:value,done:true,note:"test"});
    const r=P.progress(a,b);
    assert.equal(r.counts.compared,10,field);
    assert.equal(r.counts.metadata,1);
    assert.equal(r.counts.completed+r.counts.noteAdded,0);
    assert.equal(r.sameScope,false);
  }
});
test("exact case-sensitive joins, new scope, removed scope and reordering",()=>{
  const a=board("checkout"),b=board("checkout");
  b.files.reverse();
  assert.deepEqual(P.progress(a,b).events,[]);
  b.files[0].path=b.files[0].path.toUpperCase();
  b.files[0].done=true;
  b.files[10].done=false;
  const result=P.progress(a,b);
  assert.deepEqual(result.events,[
    {before:null,after:1,status:"added",note:null},{before:1,after:11,status:"reopened",note:null},
    {before:11,after:null,status:"removed",note:null}
  ]);
  assert.equal(result.counts.completed,0);
});
test("ambiguous and masked paths are not evidence, on either side",()=>{
  for (const input of [0,1]){
    const boards=[board("checkout"),board("checkout")], f=boards[input].files;
    f[0].path=f[1].path;
    assert.throws(()=>P.progress(...boards),/duplicate/);
    f[0].path="Group 01/File 001";
    assert.throws(()=>P.progress(...boards),/mask/);
  }
});
test("2,000 reversed positions align and blank notes are not counted as new",()=>{
  const base=board("checkout").files[0];
  const rows=Array.from({length:P.MAX_FILES},(_,i)=>({...base,path:"x"+i,note:"",done:i%2===0}));
  const now=rows.map(f=>({...f,done:!f.done,note:"  "})).reverse();
  const r=P.progress({files:rows},{files:now});
  assert.equal(r.counts.compared,2000);
  assert.equal(r.counts.completed,1000);
  assert.equal(r.counts.reopened,1000);
  assert.equal(r.counts.noteAdded,0);
  assert.equal(r.events[0].before,2000);
});
test("CLI matches the UI report on files and stdin and refuses unrelated filters",()=>{
  const out=cli([...files,"progress-json","examples/checkout.quilt.json"]);
  assert.equal(out.status,0,out.stderr);
  const r=JSON.parse(out.stdout);
  assert.deepEqual(r,P.progress(board("earlier"),board("checkout")));
  assert.equal(cli([...files,"progress","-"],read("checkout")).stdout,P.progressMarkdown(r));
  for (const options of [["--format","progress"],[...files,"json"],[...files,"progress","--only","pending"],
    [...files,"progress-json","--mask"],[...files,"progress","--demo"],[...files,"progress","--merge","x"]]){
    const reject=cli(options,read("checkout"));
    assert.equal(reject.status,1);
    assert.equal(reject.stdout,"");
  }
});
