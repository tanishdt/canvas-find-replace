const test=require('node:test');
const assert=require('node:assert/strict');
const Module=require('node:module');
const old=Module._load;
Module._load=(name,...args)=>name==='obsidian'?{Notice:class{},Plugin:class{
  registerEvent(){} registerInterval(id){this.interval=id;} registerDomEvent(doc,type,cb){doc.addEventListener(type,cb);} addCommand(c){(this.commands??=[]).push(c);}
}}:old(name,...args);
const CanvasPlugin=require('../main.js');
Module._load=old;
const clone=x=>JSON.parse(JSON.stringify(x));
class Element {
  constructor(doc,tag=''){this.ownerDocument=doc;this.tagName=tag;this.children=[];this.handlers={};this.hidden=false;this.disabled=false;this.value='';const set=new Set();this.classList={add:c=>set.add(c),remove:c=>set.delete(c),contains:c=>set.has(c)};this.attributes={};}
  setAttribute(k,v){this.attributes[k]=v;}
  appendChild(el){el.parent=this;this.children.push(el);return el;}
  replaceChildren(...els){this.children=els;for(const e of els)e.parent=this;this._text='';}
  set textContent(v){this.children=[];this._text=v;}
  get textContent(){return (this._text||'')+this.children.map(x=>x.textContent).join('');}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);}
  addEventListener(t,fn){(this.handlers[t]??=[]).push(fn);}
  fire(t,opts={}){const e={target:this,preventDefault(){this.prevented=true;},stopPropagation(){},stopImmediatePropagation(){},...opts};for(const fn of this.handlers[t]||[])fn(e);return e;}
  focus(){this.ownerDocument.focused=this;}
  select(){this.focus();}
}
class Doc extends Element{
  constructor(){super(null,'document');this.ownerDocument=this;}
  createElement(tag){return new Element(this,tag);}
  createTextNode(txt){const e=new Element(this,'#text');e.textContent=txt;return e;}
}
function fixture(){
  const doc=new Doc();global.document=doc;
  const content=doc.createElement('div');doc.appendChild(content);
  const data={nodes:[{id:'a',type:'text',text:'Rate rate café',x:0,y:0,width:100,height:100},{id:'b',type:'text',text:'rate',x:0,y:100,width:100,height:100},{id:'file',type:'file',file:'rate.md'}],edges:[{id:'edge',fromNode:'a',toNode:'b'}],unknown:1};
  const canvas={nodes:new Map(),getData:()=>clone(data),requestSave(){this.saves=(this.saves||0)+1;},zoomToBbox(b){this.lastZoom=b;}};
  for(const n of data.nodes.filter(x=>x.type==='text')){
    const node={...n,nodeEl:doc.createElement('div'),setText(t){n.text=t;this.text=t;}};
    canvas.nodes.set(n.id,node);
  }
  const view={getViewType:()=> 'canvas',canvas,file:{path:'synthetic.canvas'},containerEl:content,contentEl:content};
  const plugin=new CanvasPlugin();plugin.app={workspace:{activeLeaf:{view},on:()=>({})}};plugin.onload();
  const done=()=>{clearInterval(plugin.interval);plugin.onunload();delete global.document;};
  return {plugin,doc,data,view,canvas,done};
}
test('actual shortcut handler opens panel, navigates, replace all requires click, guarded undo',()=>{
  const f=fixture();
  try {
    assert.equal(f.doc.fire('keydown',{ctrlKey:true,key:'f'}).prevented,true);
    const p=f.plugin.panel;assert.ok(p);assert.equal(p.replaceSection.hidden,true);
    p.search.value='rate';p.search.fire('input');assert.match(p.status.textContent,/1 of 3/);
    p.search.fire('keydown',{key:'Enter'}); // handler lives on parent so call there:
    p.el.fire('keydown',{target:p.search,key:'Enter'});assert.ok(f.canvas.lastZoom);
    assert.equal(f.canvas.nodes.get('a').nodeEl.classList.contains('cfr-match-node'),true);
    p.next.fire('click');assert.match(p.status.textContent,/2 of 3/);
    f.doc.fire('keydown',{ctrlKey:true,key:'h'});assert.equal(p.replaceSection.hidden,false);
    p.replacement.value='x';p.replacement.fire('input');
    p.replaceAll.fire('click');assert.equal(f.data.nodes[0].text,'Rate rate café');
    assert.equal(p.confirm.hidden,false);
    p.confirm.children[1].fire('click');assert.equal(f.data.nodes[0].text,'x x café');assert.equal(f.data.nodes[1].text,'x');
    assert.equal(f.data.nodes[2].file,'rate.md');assert.equal(f.data.edges.length,1);
    p.undo.fire('click');assert.equal(f.data.nodes[0].text,'Rate rate café');assert.equal(f.canvas.saves,2);
    p.el.fire('keydown',{key:'Escape'});assert.equal(f.plugin.panel,null);
    f.plugin.app.workspace.activeLeaf.view={getViewType:()=> 'markdown'};
    assert.equal(f.doc.fire('keydown',{ctrlKey:true,key:'f'}).prevented,undefined);
    assert.equal(f.plugin.commands[0].checkCallback(true),false);
  } finally {f.done();}
});
test('exact single replacement and confirmation refuses changed target; input is plain text',()=>{
  const f=fixture();
  try{
    f.doc.fire('keydown',{ctrlKey:true,key:'h'});
    const p=f.plugin.panel;p.search.value='rate';p.matchCase.checked=true;p.search.fire('input');
    assert.match(p.status.textContent,/1 of 2/);
    p.replacement.value='<img src=x onerror=alert(1)>';p.replacement.fire('input');
    assert.match(p.afterPreview.textContent,/<img src=x/);
    assert.equal(p.afterPreview.children.some(n=>n.tagName==='img'),false);
    p.replacement.value='new';p.replacement.fire('input');p.replaceOne.fire('click');
    assert.equal(f.data.nodes[0].text,'Rate new café');
    p.replaceAll.fire('click');const confirm=p.confirm.children[1];
    f.data.nodes[1].text='external edit';f.canvas.nodes.get('b').text='external edit';
    confirm.fire('click');assert.match(p.status.textContent,/changed/);
    assert.equal(f.data.nodes[1].text,'external edit');
  }finally{f.done();}
});
