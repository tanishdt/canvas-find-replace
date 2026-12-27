import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const dir=new URL('../',import.meta.url);
const source=await fs.readFile(new URL('main.js',dir),'utf8');
const css=await fs.readFile(new URL('styles.css',dir),'utf8');
const browser=await chromium.launch({...(process.env.CFR_CHROMIUM ? {executablePath:process.env.CFR_CHROMIUM}:{}),headless:true,args:['--no-sandbox']});
try {
for (const width of [1024,360]) {
  const page=await browser.newPage({viewport:{width,height:720},isMobile:width===360,hasTouch:width===360});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.setContent('<meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0;font:14px Arial;--background-primary:#fff;--background-secondary:#f7f7f9;--background-modifier-border:#ddd;--text-muted:#555;--text-normal:#222;--text-accent:#6147db;--text-highlight-bg:#ffe981;--interactive-accent:#6147db;--color-orange:#e7792b;--font-ui-small:14px;--font-ui-smaller:12px;--font-ui-medium:16px;--shadow-s:0 2px 12px #0002;}#host{position:relative;height:720px;background:#fafafa}button,input{font:inherit} .mockcard{position:absolute;padding:12px;border:1px solid #bbb;border-radius:6px;white-space:pre-wrap;} #card-a{left:12px;top:430px;width:140px}#card-b{left:175px;top:530px;width:130px}</style><div id="host"><div id="card-a" class="mockcard"></div><div id="card-b" class="mockcard"></div></div>');
  await page.addStyleTag({content:css});
  await page.evaluate(()=>{
    window.module={};window.require=()=>({Notice:class{},Plugin:class{
      registerEvent(){} registerInterval(id){this.interval=id;} registerDomEvent(doc,type,fn,capture){doc.addEventListener(type,fn,capture);}
      addCommand(){}}});
    window.state={nodes:[{id:'a',type:'text',text:'Rate rate Café',x:1,y:0,width:120,height:100},{id:'b',type:'text',text:'RATE rate',x:10,y:100,width:100,height:100},{id:'file',type:'file',file:'rate.md',x:0,y:0,width:100,height:100}],edges:[{id:'e',fromNode:'a',toNode:'b'}],custom:'preserve'};
    window.saves=0;window.zooms=[];
    const canvas={nodes:new Map(),getData:()=>JSON.parse(JSON.stringify(window.state)),requestSave:()=>window.saves++,zoomToBbox:b=>window.zooms.push(b)};
    for(const n of state.nodes.filter(n=>n.type==='text')){const el=document.querySelector('#card-'+n.id);el.textContent=n.text;
      const node={...n,nodeEl:el,setText(text){n.text=text;this.text=text;el.textContent=text;}};
      canvas.nodes.set(n.id,node);}
    window.mockView={getViewType:()=> 'canvas',file:{path:'synthetic.canvas'},containerEl:document.querySelector('#host'),contentEl:document.querySelector('#host'),canvas};
  });
  await page.addScriptTag({content:source+'\nwindow.CanvasFindReplace=module.exports;'});
  await page.evaluate(()=>{window.plugin=new CanvasFindReplace();plugin.app={workspace:{activeLeaf:{view:mockView},on:()=>({})}};plugin.onload();});
  // Actual shortcut entry point, not direct panel constructor.
  await page.keyboard.press('Control+f');
  await page.getByRole('textbox',{name:'Find text'}).fill('rate');
  assert.match(await page.locator('.cfr-status').textContent(),/1 of 4 matches/);
  await page.getByRole('textbox',{name:'Find text'}).press('Enter');
  assert.equal(await page.evaluate(()=>zooms.length),1);
  assert.equal(await page.locator('#card-a').evaluate(el=>el.classList.contains('cfr-match-node')),true);
  await page.getByRole('button',{name:'Next match'}).click();
  assert.match(await page.locator('.cfr-status').textContent(),/2 of 4/);
  await page.getByRole('checkbox',{name:'Match case'}).check();
  assert.match(await page.locator('.cfr-status').textContent(),/1 of 2/);
  await page.keyboard.press('Control+h');
  await page.getByRole('textbox',{name:'Replacement text'}).fill('yield');
  await page.getByRole('button',{name:'Replace',exact:true}).click();
  assert.equal(await page.evaluate(()=>state.nodes[0].text),'Rate yield Café');
  await page.getByRole('button',{name:'Replace all',exact:true}).click();
  assert.equal(await page.evaluate(()=>state.nodes[1].text),'RATE rate');
  await page.getByRole('button',{name:'Confirm replace all'}).click();
  assert.equal(await page.evaluate(()=>state.nodes[1].text),'RATE yield');
  assert.equal(await page.evaluate(()=>state.nodes[2].file),'rate.md');
  assert.deepEqual(await page.evaluate(()=>state.edges),[{id:'e',fromNode:'a',toNode:'b'}]);
  await page.getByRole('button',{name:'Undo replace'}).click();
  assert.equal(await page.evaluate(()=>state.nodes[1].text),'RATE rate');
  await page.getByRole('checkbox',{name:'Match case'}).uncheck();
  await page.getByRole('button',{name:'Replace all',exact:true}).click();
  await page.evaluate(()=>{const n=state.nodes[1];n.text='external edit';mockView.canvas.nodes.get('b').text=n.text;});
  await page.getByRole('button',{name:'Confirm replace all'}).click();
  assert.match(await page.locator('.cfr-status').textContent(),/changed/i);
  assert.equal(await page.evaluate(()=>state.nodes[1].text),'external edit');
  // XSS literal preview never creates markup as HTML.
  await page.getByRole('textbox',{name:'Find text'}).fill('Rate');
  await page.getByRole('textbox',{name:'Replacement text'}).fill('<img src=x onerror=alert(1)>');
  assert.equal(await page.locator('.cfr-after img').count(),0);
  assert.match(await page.locator('.cfr-after').textContent(),/<img src=x/);
  assert.equal(await page.locator('.cfr-panel').evaluate(el=>el.getBoundingClientRect().right<=innerWidth),true);
  await page.getByRole('textbox',{name:'Replacement text'}).fill('Yield');
  await page.getByRole('textbox',{name:'Find text'}).press('Enter');
  await page.evaluate(()=>{const label=document.createElement('div');label.textContent='SYNTHETIC CANVAS TEST FIXTURE · NOT NATIVE OBSIDIAN';Object.assign(label.style,{position:'absolute',bottom:'12px',left:'12px',fontSize:'11px',letterSpacing:'0.05em',color:'#666'});document.querySelector('#host').append(label);});
  await page.screenshot({path:new URL('canvas-find-replace-demo-'+width+'.png',dir).pathname});
  await page.getByRole('textbox',{name:'Find text'}).press('Escape');
  assert.equal(await page.locator('.cfr-panel').count(),0);
  // Native Markdown shortcut not consumed.
  const prevented=await page.evaluate(()=>{plugin.app.workspace.activeLeaf.view={getViewType:()=> 'markdown'};return !document.dispatchEvent(new KeyboardEvent('keydown',{key:'f',ctrlKey:true,cancelable:true,bubbles:true}));});
  assert.equal(prevented,false);
  assert.deepEqual(errors,[]);
  await page.evaluate(()=>{clearInterval(plugin.interval);plugin.onunload();});
  console.log('PASS '+width+'px: Ctrl+F/H; case and navigation; one/all; confirmed writes; conflict; undo; literal XSS preview; viewport; Markdown untouched.');
  await page.close();
}
} finally { await browser.close(); }
