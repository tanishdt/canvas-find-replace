'use strict';

const { Plugin, Notice } = require('obsidian');

/** Literal matches, in reading order. Offsets use JavaScript UTF-16 indices. */
function findMatches(data, query, matchCase = false) {
  if (!query || typeof query !== 'string') return [];
  const meta = new Set([46,42,43,63,94,36,123,125,40,41,124,91,93,92]);
  const escaped = Array.from(query, char => meta.has(char.codePointAt(0)) ? String.fromCharCode(92)+char : char).join('');
  const expression = new RegExp(escaped, matchCase ? 'gu' : 'giu');
  const result = [];
  const cards = (data?.nodes || []).filter(n => n.type === 'text' && typeof n.text === 'string')
    .slice().sort((a,b) => (a.y || 0)-(b.y || 0) || (a.x || 0)-(b.x || 0));
  for (const card of cards) {
    expression.lastIndex = 0;
    for (const match of card.text.matchAll(expression)) {
      result.push({ id: card.id, start: match.index, end: match.index + match[0].length, value: match[0], source: card.text });
    }
  }
  return result;
}

function makeEdits(matches, replacement) {
  if (typeof replacement !== 'string') throw new Error('Replacement must be text.');
  const grouped = new Map();
  for (const m of matches) {
    if (!grouped.has(m.id)) grouped.set(m.id, []);
    grouped.get(m.id).push(m);
  }
  const edits = [];
  for (const [id, group] of grouped) {
    const original = group[0].source;
    const sorted = group.slice().sort((a,b)=>a.start-b.start);
    let next = '', previousEnd = 0, count = 0;
    for (const m of sorted) {
      if (m.source !== original || m.start < previousEnd || m.end <= m.start ||
          original.slice(m.start,m.end) !== m.value) throw new Error('The match list changed. Search again.');
      next += original.slice(previousEnd,m.start) + replacement;
      previousEnd = m.end;
      if (m.value !== replacement) count++;
    }
    next += original.slice(previousEnd);
    if (next !== original) edits.push({ id, before: original, after: next, count });
  }
  return edits;
}

function canvasData(canvas) {
  if (!canvas || typeof canvas.getData !== 'function') throw new Error('This Canvas version does not expose its live data.');
  const data = canvas.getData();
  if (!data || !Array.isArray(data.nodes) || !Array.isArray(data.edges)) throw new Error('This Canvas has unavailable or invalid live data.');
  return JSON.parse(JSON.stringify(data));
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(k => [k, canonical(value[k])]));
  return value;
}
function same(a,b) { return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b)); }

function expectedDocument(before, edits) {
  const copy = JSON.parse(JSON.stringify(before));
  const byId = new Map(copy.nodes.map(n => [n.id,n]));
  if (byId.size !== copy.nodes.length) throw new Error('Duplicate Canvas card IDs.');
  for (const e of edits) {
    const n = byId.get(e.id);
    if (!n || n.type !== 'text' || n.text !== e.before) throw new Error('A card changed since the preview. Search again.');
    n.text = e.after;
  }
  return copy;
}

/**
 * Modify live text-card objects, never write raw vault files. Verify the complete
 * visible Canvas JSON (all unrelated fields preserved), then request a native save.
 * API is undocumented, feature-checked. No speculative file-write fallback.
 */
function applyEdits(canvas, edits) {
  if (!edits.length) return 0;
  if (canvas?.readonly === true || canvas?.readOnly === true) throw new Error('This Canvas is read-only.');
  if (typeof canvas?.requestSave !== 'function' || typeof canvas?.nodes?.get !== 'function')
    throw new Error('This Canvas version cannot safely save replacements.');
  const before = canvasData(canvas);
  const expected = expectedDocument(before,edits);
  const targets = edits.map(edit => {
    const node = canvas.nodes.get(edit.id);
    if (!node || typeof node.setText !== 'function') throw new Error('A text card cannot safely be edited.');
    if (node.isEditing === true || node.editing === true) throw new Error('Finish editing the active card, then try replacing.');
    if (typeof node.text === 'string' && node.text !== edit.before) throw new Error('A card changed since the preview. Search again.');
    return { edit, node };
  });
  if (!same(canvasData(canvas),before)) throw new Error('The Canvas changed. Search again.');
  const applied = [];
  try {
    for (const target of targets) {
      applied.push(target);
      target.node.setText(target.edit.after);
    }
    if (!same(canvasData(canvas),expected)) throw new Error('The Canvas did not preserve all card and connection data.');
    canvas.requestSave();
    return edits.reduce((sum,e)=>sum+e.count,0);
  } catch (error) {
    let rollbackError = null;
    for (const {node,edit} of applied.reverse()) {
      try { node.setText(edit.before); } catch (e) { rollbackError = e; }
    }
    try {
      if (!same(canvasData(canvas),before)) {
        // A changed implementation may resize cards as a side effect. The
        // known Canvas setData API is a last-resort recovery only; verify the
        // entire original snapshot before requesting a save.
        if (typeof canvas.setData !== 'function') throw new Error('Rollback verification failed.');
        canvas.setData(before);
        if (!same(canvasData(canvas),before)) throw new Error('Rollback verification failed.');
        rollbackError = null;
      }
      canvas.requestSave();
    } catch (e) { rollbackError = e; }
    if (rollbackError) throw new Error('Replacement interrupted; rollback could not be verified. Review the Canvas and use native undo if needed.');
    throw new Error('No replacement saved: ' + error.message);
  }
}

function inverseEdits(edits) {
  return edits.map(e => ({id:e.id, before:e.after, after:e.before, count:e.count}));
}

function makeElement(parent, tag, attrs = {}, label = '') {
  const el = parent.ownerDocument.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') el.className = value;
    else el.setAttribute(key, String(value));
  }
  if (label) el.textContent = label;
  parent.appendChild(el);
  return el;
}

function appendMatch(el,match,replacement) {
  el.replaceChildren();
  const before = match.source.slice(Math.max(0,match.start-66),match.start);
  const after = match.source.slice(match.end,match.end+66);
  el.appendChild(el.ownerDocument.createTextNode((match.start>66?'…':'')+before));
  makeElement(el,'mark',{}, replacement === undefined ? match.value : (replacement || '(deleted)'));
  el.appendChild(el.ownerDocument.createTextNode(after+(match.end+66<match.source.length?'…':'')));
}

class FindPanel {
  constructor(plugin,view,replaceMode) {
    this.plugin=plugin; this.view=view; this.canvas=view.canvas; this.path=view.file?.path;
    this.matches=[]; this.index=-1; this.jumped=false; this.pending=null;
    this.highlighted=null; this.lastSnapshot='';
    const container=view.contentEl || view.containerEl;
    if (!container) throw new Error('The active Canvas has no content container.');
    this.el=makeElement(container,'section',{class:'cfr-panel','aria-label':'Canvas Find and Replace',role:'region'});
    const header=makeElement(this.el,'div',{class:'cfr-header'});
    makeElement(header,'strong',{},'Canvas Find & Replace');
    const close=makeElement(header,'button',{type:'button',class:'cfr-icon','aria-label':'Close find panel',title:'Close (Esc)'},'×');
    close.addEventListener('click',()=>plugin.closePanel());
    const findRow=makeElement(this.el,'div',{class:'cfr-row'});
    this.search=makeElement(findRow,'input',{type:'text',placeholder:'Find in canvas…','aria-label':'Find text',class:'cfr-input'});
    this.previous=makeElement(findRow,'button',{type:'button','aria-label':'Previous match',title:'Previous (Shift+Enter)'},'↑');
    this.next=makeElement(findRow,'button',{type:'button','aria-label':'Next match',title:'Next (Enter)'},'↓');
    const tools=makeElement(this.el,'div',{class:'cfr-options'});
    const caseLabel=makeElement(tools,'label',{class:'cfr-check'});
    this.matchCase=makeElement(caseLabel,'input',{type:'checkbox','aria-label':'Match case'});
    makeElement(caseLabel,'span',{},'Match case');
    this.toggle=makeElement(tools,'button',{type:'button',class:'cfr-link'},'Show replace');
    this.status=makeElement(this.el,'div',{class:'cfr-status',role:'status','aria-live':'polite'});
    this.preview=makeElement(this.el,'button',{type:'button',class:'cfr-preview','aria-label':'Go to current match'});
    this.replaceSection=makeElement(this.el,'div',{class:'cfr-replace'});
    const replaceRow=makeElement(this.replaceSection,'div',{class:'cfr-row'});
    this.replacement=makeElement(replaceRow,'input',{type:'text',placeholder:'Replace with…','aria-label':'Replacement text',class:'cfr-input'});
    const actions=makeElement(this.replaceSection,'div',{class:'cfr-row cfr-actions'});
    this.replaceOne=makeElement(actions,'button',{type:'button'},'Replace');
    this.replaceAll=makeElement(actions,'button',{type:'button',class:'mod-cta'},'Replace all');
    this.undo=makeElement(actions,'button',{type:'button'},'Undo replace');
    this.afterPreview=makeElement(this.replaceSection,'div',{class:'cfr-after','aria-label':'Replacement preview'});
    this.confirm=makeElement(this.replaceSection,'div',{class:'cfr-confirm'});
    this.confirm.hidden=true;
    this.scope=makeElement(this.el,'div',{class:'cfr-scope'},'Text cards only · attached files unchanged');
    this.search.addEventListener('input',()=>this.refresh(true));
    this.matchCase.addEventListener('change',()=>this.refresh(true));
    this.replacement.addEventListener('input',()=>{this.clearConfirm();this.render();});
    this.previous.addEventListener('click',()=>this.step(-1));
    this.next.addEventListener('click',()=>this.step(1));
    this.preview.addEventListener('click',()=>this.jump());
    this.toggle.addEventListener('click',()=>this.setMode(this.replaceSection.hidden));
    this.replaceOne.addEventListener('click',()=>this.perform(false));
    this.replaceAll.addEventListener('click',()=>this.perform(true));
    this.undo.addEventListener('click',()=>this.performUndo());
    this.el.addEventListener('keydown',event=>{
      if (event.key==='Escape') {event.preventDefault();event.stopPropagation();plugin.closePanel();}
      if (event.key==='Enter' && event.target===this.search) {
        event.preventDefault();event.stopPropagation();this.step(event.shiftKey?-1:1);
      }
      if (event.key==='Enter' && event.target===this.replacement) {
        event.preventDefault();event.stopPropagation();this.perform(false);
      }
      event.stopPropagation();
    });
    // Prevent Canvas drag/selection handlers from interpreting panel interactions.
    for(const type of ['pointerdown','mousedown','dblclick','wheel']) this.el.addEventListener(type,e=>e.stopPropagation());
    this.setMode(replaceMode,false);
    this.refresh(true);
    this.search.focus();
  }
  setMode(replaceMode,focus=true) {
    this.replaceSection.hidden=!replaceMode;
    this.toggle.textContent=replaceMode?'Hide replace':'Show replace';
    this.clearConfirm();
    this.render();
    if (focus) this.search.focus();
  }
  clearConfirm() { this.pending=null; this.confirm?.replaceChildren(); if(this.confirm)this.confirm.hidden=true; }
  clearHighlight() {
    this.highlighted?.classList?.remove('cfr-match-node');
    this.highlighted=null;
  }
  assertActive() {
    if (this.plugin.activeCanvas()!==this.view || this.view.canvas!==this.canvas || this.view.file?.path!==this.path)
      throw new Error('The active Canvas changed. Open Find & Replace again.');
  }
  refresh(reset=false) {
    try {
      this.assertActive();
      const data=canvasData(this.canvas);
      const snapshot=JSON.stringify(data.nodes.filter(n=>n.type==='text').map(n=>[n.id,n.text,n.x,n.y]));
      const previous=this.matches[this.index];
      const changed=snapshot!==this.lastSnapshot;
      if (!reset && !changed) return;
      this.lastSnapshot=snapshot;
      this.matches=findMatches(data,this.search.value,this.matchCase.checked);
      let index=-1;
      if (!reset && previous) index=this.matches.findIndex(m=>m.id===previous.id && m.start===previous.start && m.source===previous.source);
      if (index<0) { this.index=this.matches.length?0:-1;this.jumped=false;this.clearHighlight(); }
      else this.index=index;
      this.clearConfirm();this.render();
    } catch(error) { this.matches=[];this.index=-1;this.clearHighlight();this.clearConfirm();this.render(error.message); }
  }
  render(message) {
    const count=this.matches.length, match=this.matches[this.index];
    this.status.textContent=message || (!this.search.value?'Type to find text in this Canvas':count?(`${this.index+1} of ${count} match${count===1?'':'es'} · ${new Set(this.matches.map(m=>m.id)).size} card(s)`):'No matches');
    this.previous.disabled=!count;this.next.disabled=!count;
    this.replaceOne.disabled=!count;this.replaceAll.disabled=!count;
    this.undo.disabled=!this.plugin.undoRecords.has(this.canvas);
    this.preview.hidden=!match;
    this.afterPreview.hidden=!match;
    if (match) { appendMatch(this.preview,match); appendMatch(this.afterPreview,match,this.replacement.value); }
  }
  step(delta) {
    this.refresh();
    if (!this.matches.length) return;
    if(this.jumped) this.index=(this.index+delta+this.matches.length)%this.matches.length;
    else if(delta<0) this.index=this.matches.length-1;
    this.clearConfirm();this.jump();
  }
  jump() {
    try {
      this.assertActive();this.refresh();
      const m=this.matches[this.index];if(!m)return;
      const node=this.canvas.nodes?.get(m.id);
      if(!node)throw new Error('Card is unavailable. Search again.');
      this.clearHighlight();this.jumped=true;
      const el=node.nodeEl || node.containerEl || node.contentEl;
      if(el?.classList){el.classList.add('cfr-match-node');this.highlighted=el;}
      if(typeof this.canvas.zoomToBbox==='function' &&
          [node.x,node.y,node.width,node.height].every(Number.isFinite)){
        const pad=40;this.canvas.zoomToBbox({minX:node.x-pad,minY:node.y-pad,maxX:node.x+node.width+pad,maxY:node.y+node.height+pad});
      } else if(typeof this.canvas.selectOnly==='function'&&typeof this.canvas.zoomToSelection==='function'){
        this.canvas.selectOnly(node);this.canvas.zoomToSelection();
      }
      this.render();
    } catch(error){this.render(error.message);}
  }
  perform(all) {
    try {
      this.assertActive();
      // Do not silently replace a different match after external edits.
      const data=canvasData(this.canvas);
      const fresh=findMatches(data,this.search.value,this.matchCase.checked);
      if(!same(fresh,this.matches)){this.refresh(true);throw new Error('Matches changed. Review the updated preview and try again.');}
      const matches=all?fresh:[fresh[this.index]].filter(Boolean);
      const edits=makeEdits(matches,this.replacement.value);
      if(!edits.length){this.render('Nothing to replace.');return;}
      if(all) {
        this.pending={edits,query:this.search.value,replacement:this.replacement.value,matchCase:this.matchCase.checked,matches:fresh};
        this.confirm.replaceChildren();this.confirm.hidden=false;
        const count=edits.reduce((s,e)=>s+e.count,0);
        makeElement(this.confirm,'p',{},`Replace ${count} occurrence(s) in ${edits.length} text card(s)?`);
        const b=makeElement(this.confirm,'button',{type:'button',class:'mod-warning'},'Confirm replace all');
        const cancel=makeElement(this.confirm,'button',{type:'button'},'Cancel');
        b.addEventListener('click',()=>this.commitAll());cancel.addEventListener('click',()=>this.clearConfirm());
        return;
      }
      this.commit(edits);
    }catch(error){this.render(error.message);}
  }
  commitAll() {
    try {
      this.assertActive();
      const p=this.pending;if(!p)return;
      const fresh=findMatches(canvasData(this.canvas),this.search.value,this.matchCase.checked);
      if(this.search.value!==p.query||this.replacement.value!==p.replacement||this.matchCase.checked!==p.matchCase||!same(fresh,p.matches)){
        this.refresh(true);throw new Error('The search changed. Preview Replace all again.');
      }
      this.clearConfirm();this.commit(p.edits);
    }catch(error){this.clearConfirm();this.render(error.message);}
  }
  commit(edits) {
    this.assertActive();
    const count=applyEdits(this.canvas,edits);
    this.plugin.undoRecords.set(this.canvas,{path:this.path,edits:inverseEdits(edits)});
    this.clearConfirm();this.refresh(true);
    this.render(`Replaced ${count} occurrence(s) in ${edits.length} card(s). ${this.matches.length} match(es) remain.`);
    new Notice(`Canvas: replaced ${count} occurrence(s).`);
  }
  performUndo() {
    try {
      this.assertActive();const record=this.plugin.undoRecords.get(this.canvas);
      if(!record||record.path!==this.path)return;
      applyEdits(this.canvas,record.edits);
      this.plugin.undoRecords.delete(this.canvas);this.refresh(true);
      this.render('Last replacement undone.');new Notice('Canvas replacement undone.');
    }catch(error){this.render('Undo refused: '+error.message);}
  }
  dispose() {this.clearHighlight();this.clearConfirm();this.el.remove();}
}

class CanvasFindReplace extends Plugin {
  onload() {
    this.undoRecords=new WeakMap();
    this.panel=null;this.documents=new Set();
    this.bindDocument(document);
    this.registerEvent(this.app.workspace.on('active-leaf-change',()=>{
      if(this.panel&&this.activeCanvas()!==this.panel.view)this.closePanel();
      const doc=this.activeCanvas()?.containerEl?.ownerDocument;if(doc)this.bindDocument(doc);
    }));
    this.registerInterval(setInterval(()=>{
      if(this.panel){if(this.activeCanvas()!==this.panel.view)this.closePanel();else this.panel.refresh();}
    },700));
    for(const [id,name,replace] of [['find','Find text in active Canvas',false],['replace','Find and replace text in active Canvas',true]]) {
      this.addCommand({id,name,checkCallback:checking=>{
        const view=this.activeCanvas();if(!view)return false;
        if(!checking)this.openPanel(view,replace);
        return true;
      }});
    }
  }
  bindDocument(doc) {
    if(this.documents.has(doc))return;this.documents.add(doc);
    this.registerDomEvent(doc,'keydown',event=>{
      if(!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey||event.isComposing)return;
      const key=event.key?.toLowerCase();
      if(key!=='f'&&key!=='h')return;
      const view=this.activeCanvas();if(!view)return;
      // Don't steal shortcuts from another Obsidian window.
      if(view.containerEl?.ownerDocument!==doc)return;
      event.preventDefault();event.stopImmediatePropagation();
      this.openPanel(view,key==='h');
    },true);
  }
  activeCanvas() {
    const view=this.app.workspace.activeLeaf?.view;
    if(!view||view.getViewType?.()!=='canvas'||!view.canvas||!view.file)return null;
    return view;
  }
  openPanel(view,replace) {
    try{
      if(this.panel?.view===view&&this.panel.canvas===view.canvas){this.panel.setMode(replace);this.panel.search.select();return;}
      this.closePanel();this.panel=new FindPanel(this,view,replace);
    }catch(error){new Notice('Canvas Find & Replace: '+error.message);}
  }
  closePanel(){this.panel?.dispose();this.panel=null;}
  onunload(){this.closePanel();this.documents?.clear();}
}

module.exports=CanvasFindReplace;
// Explicit pure/testable core; does not touch vault or browser in tests.
module.exports._test={findMatches,makeEdits,expectedDocument,applyEdits,inverseEdits,same,FindPanel};
