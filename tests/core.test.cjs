const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const oldLoad = Module._load;
Module._load=(name,...args)=>name==='obsidian'?{Plugin:class{},Notice:class{}}:oldLoad(name,...args);
const { _test: { findMatches, makeEdits, expectedDocument, applyEdits, inverseEdits } }=require('../main.js');
Module._load=oldLoad;
const copy=x=>JSON.parse(JSON.stringify(x));
const fixture=()=>({
  nodes:[
    {id:'later',type:'text',text:'Rate rate — Naïve Café ☕. [x] $y$',x:4,y:20,width:110,height:120,color:'1',custom:{v:3}},
    {id:'first',type:'text',text:'RATE rate RATE',x:-2,y:0,width:150,height:100},
    {id:'file',type:'file',file:'rate.md',x:0,y:2,width:100,height:100,text:'rate'},
    {id:'group',type:'group',label:'rate',x:0,y:50,width:500,height:400},
    {id:'link',type:'link',url:'https://example.com/rate',x:0,y:100,width:100,height:100}
  ],
  edges:[{id:'e',fromNode:'first',toNode:'later',label:'rate',custom:true}],
  extra:{keep:[1,2,3]}
});
function fakeCanvas(data=fixture(), options={}) {
  let state=copy(data);let saves=0;
  const canvas={getData:()=>copy(state),requestSave:()=>{saves++;if(options.saveThrows)throw new Error('save blocked');},nodes:new Map(),readonly:!!options.readonly};
  for(const initial of state.nodes) {
    if(initial.type!=='text')continue;
    const originalText=initial.text;
    const node={id:initial.id,isEditing:options.editing===initial.id,setText(value){
      const current=state.nodes.find(n=>n.id===initial.id);
      if(options.throwNode===initial.id&&value!==originalText)throw new Error('injected error');
      current.text=value;
      if(options.sideEffect===initial.id && value!==originalText)current.width+=1;
    }};
    Object.defineProperty(node,'text',{get(){return state.nodes.find(n=>n.id===initial.id).text;}});
    canvas.nodes.set(initial.id,node);
  }
  if(options.recovery)canvas.setData=data=>{state=copy(data);};
  canvas.saved=()=>saves;
  canvas.external=(id,text)=>{state.nodes.find(n=>n.id===id).text=text;};
  return canvas;
}

test('all literal matches, stable top-to-bottom order, no attachment or edge labels',()=>{
  const m=findMatches(fixture(),'rate');
  assert.deepEqual(m.map(x=>[x.id,x.value,x.start]),[
    ['first','RATE',0],['first','rate',5],['first','RATE',10],['later','Rate',0],['later','rate',5]]);
});
test('case sensitive mode',()=>assert.equal(findMatches(fixture(),'rate',true).length,2));
test('no match and empty query produce zero safely',()=>{
  assert.deepEqual(findMatches(fixture(),''),[]);assert.deepEqual(findMatches(fixture(),'xyz'),[]);
});
test('literal regex punctuation and dollars, slashes, brackets',()=>{
  const data=fixture();data.nodes[0].text='[x] a.b $5 \\ a+b (?) [x]';
  for(const q of ['[x]','a.b','$5','\\','a+b','(?)']){
    assert.equal(findMatches(data,q,true).length,q==='[x]'?2:1,q);
  }
});
test('Unicode case matching offsets preserve all surrounding text',()=>{
  const data=fixture();const m=findMatches(data,'cAFÉ');
  assert.equal(m.length,1);const edits=makeEdits(m,'茶☕');
  assert.equal(edits[0].after,'Rate rate — Naïve 茶☕ ☕. [x] $y$');
});
test('replacement dollar tokens and regex are inserted literally',()=>{
  const m=findMatches(fixture(),'rate',true);
  const edits=makeEdits(m,'$& $1 [new]');
  assert.equal(edits[0].after,'RATE $& $1 [new] RATE');
});
test('replace only one exact match',()=>{
  const data=fixture(),edits=makeEdits([findMatches(data,'rate')[1]],'yield');
  assert.equal(edits.length,1);assert.equal(edits[0].after,'RATE yield RATE');assert.equal(edits[0].count,1);
});
test('replace all reports changed occurrences only, preserves all data including custom metadata and geometry',()=>{
  const data=fixture(),edits=makeEdits(findMatches(data,'rate'),'rate');
  assert.equal(edits.reduce((s,e)=>s+e.count,0),3);
  const canvas=fakeCanvas(data);
  assert.equal(applyEdits(canvas,edits),3);
  assert.deepEqual(canvas.getData(),expectedDocument(data,edits));assert.equal(canvas.saved(),1);
});
test('empty replacement deletes and plugin undo restores precisely',()=>{
  const data=fixture(),canvas=fakeCanvas(data),edits=makeEdits(findMatches(data,'rate'),'');
  assert.equal(applyEdits(canvas,edits),5);
  assert.equal(applyEdits(canvas,inverseEdits(edits)),5);
  assert.deepEqual(canvas.getData(),data);assert.equal(canvas.saved(),2);
});
test('stale target refuses mutation, leaves later external change intact',()=>{
  const canvas=fakeCanvas(),edits=makeEdits(findMatches(canvas.getData(),'rate'),'new');
  canvas.external('first','my later edit');const before=canvas.getData();
  assert.throws(()=>applyEdits(canvas,edits),/changed/);assert.deepEqual(canvas.getData(),before);assert.equal(canvas.saved(),0);
});
test('undo refuses altered card, preserves subsequent edit',()=>{
  const canvas=fakeCanvas(),edits=makeEdits(findMatches(canvas.getData(),'rate'),'new');
  applyEdits(canvas,edits);canvas.external('first','changed afterwards');const before=canvas.getData();
  assert.throws(()=>applyEdits(canvas,inverseEdits(edits)),/changed/);assert.deepEqual(canvas.getData(),before);
});
test('read-only and actively editing card refused before writes',()=>{
  for(const opts of [{readonly:true},{editing:'later'}]){
    const canvas=fakeCanvas(fixture(),opts),before=canvas.getData();
    assert.throws(()=>applyEdits(canvas,makeEdits(findMatches(before,'rate'),'new')),/read.only|editing/);
    assert.deepEqual(canvas.getData(),before);assert.equal(canvas.saved(),0);
  }
});
test('injected partial failure rolls original text back and verifies',()=>{
  const data=fixture(),canvas=fakeCanvas(data,{throwNode:'later'});
  assert.throws(()=>applyEdits(canvas,makeEdits(findMatches(data,'rate'),'new')),/No replacement saved/);
  assert.deepEqual(canvas.getData(),data);
});
test('incompatible node metadata change reports rollback mismatch rather than pretending success',()=>{
  const data=fixture(),canvas=fakeCanvas(data,{sideEffect:'later'});
  assert.throws(()=>applyEdits(canvas,makeEdits(findMatches(data,'rate'),'new')),/rollback could not be verified/);
  assert.equal(canvas.getData().nodes[0].text,data.nodes[0].text);
});
test('invalid API fails closed, no raw file fallback',()=>{
  assert.throws(()=>applyEdits({getData:fixture,nodes:new Map()},makeEdits(findMatches(fixture(),'rate'),'x')),/safely save/);
});
test('duplicate IDs and invalid/overlapping offsets rejected',()=>{
  const data=fixture(),m=findMatches(data,'rate');
  assert.throws(()=>makeEdits([m[0],m[0]],'x'),/changed/);
  data.nodes.push({...data.nodes[0]});
  assert.throws(()=>expectedDocument(data,makeEdits([m[0]],'x')),/Duplicate/);
});

test('when native snapshot recovery exists, unexpected geometry change is fully rolled back',()=>{
 const data=fixture(),canvas=fakeCanvas(data,{sideEffect:'later',recovery:true});
 assert.throws(()=>applyEdits(canvas,makeEdits(findMatches(data,'rate'),'new')),/No replacement saved/);
 assert.deepEqual(canvas.getData(),data);
});
