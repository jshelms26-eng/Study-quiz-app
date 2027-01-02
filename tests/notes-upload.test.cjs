const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'..');
test('notes importer stays outside the surrounding textarea label and reads selected text',async()=>{
 function node(tag){return {tag,dataset:{},children:[],classList:{add(){},remove(){}},handlers:{},querySelector(){return null},setAttribute(){},prepend(...children){this.children.unshift(...children);children.forEach(c=>c.parentNode=this)},append(...children){this.children.push(...children);children.forEach(c=>c.parentNode=this)},before(n){this.beforeNode=n},addEventListener(e,f){this.handlers[e]=f},dispatchEvent(e){this.lastEvent=e},isConnected:true}}
 const field=node('textarea'),label=node('label');field.id='ac-notes';field.value='';field.maxLength=50000;field.closest=()=>label;
 const window={addEventListener(){},estudiosoAccount:()=> 'local-test'};vm.runInNewContext(fs.readFileSync(path.join(root,'notes.js'),'utf8'),{window,document:{createElement:node},Event:class{constructor(type){this.type=type}},setTimeout,clearTimeout});
 window.knoviNotes(field);const zone=label.beforeNode;
 assert.ok(zone);assert.equal(field.beforeNode,undefined);
 const picker=zone.children.find(n=>n.tag==='input'),pickerLabel=zone.children.find(n=>n.tag==='label');
 assert.equal(picker.type,'file');assert.equal(pickerLabel.htmlFor,picker.id);
 assert.match(picker.accept,/pdf/);
 picker.files=[{name:'lesson.txt',size:11,type:'text/plain',text:async()=> 'Sample note'}];picker.handlers.change();
 await new Promise(r=>setImmediate(r));assert.equal(field.value,'Sample note');assert.equal(field.lastEvent.type,'input');assert.equal(picker.disabled,false);
});
test('file picker uses normal document flow rather than an invisible full-page overlay',()=>{
 const css=fs.readFileSync(path.join(root,'workspace.css'),'utf8'),picker=css.match(/\.note-import input\[type=file\]\{([^}]+)\}/)?.[1];assert.ok(picker);
 assert.match(picker,/position:static/);assert.match(picker,/height:auto/);assert.match(picker,/opacity:1/);assert.doesNotMatch(picker,/position:absolute|opacity:0|inset:0/);
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');assert.match(html,/notes\.js\?v=\d+/);assert.match(html,/workspace\.css\?v=[a-z0-9]+/);
});

test('slide imports reuse matching backgrounds, preserve distinct diagrams and scan image-only pages in fast mode',async()=>{
 const source=fs.readFileSync(path.join(root,'notes.js'),'utf8');
 const window={estudiosoAccount:()=> 'test',addEventListener(){}};
 let scans=0,workers=0,closed=0,lists=0;
 const pdf={numPages:5,async destroy(){},async getPage(n){return {
  async getTextContent(){return {items:[{str:n===5?'':'Slide '+n}]}},
  async getOperatorList(){lists++;return {fnArray:[1]}},cleanup(){},n
 }}};
 const ctx={window,crypto:require('node:crypto').webcrypto,setTimeout,clearTimeout,pdf,
   started(){workers++},stopped(){closed++},scan(x){scans++;return "Diagram "+x}};
 vm.runInNewContext(source.replace('  const fileLimit =',`
   scanner=()=>{started();return {read:async c=>scan(c.pixel),close:async()=>stopped()}};
   openPdf=async()=>({pdf,OPS:{paintImageXObject:1}});
   draw=async page=>{const pixel=page.n<=3?1:page.n;return {width:1,height:1,pixel,getContext:()=>({getImageData:()=>({data:new Uint8Array([pixel,0,0,255])})})}};
   window.run=async fast=>{
     const reader=batchReader();
     try{return await readPdf({name:"slides.pdf"},()=>{},false,()=>true,24000,reader,fast)}
     finally{await reader.close()}
   };
   const fileLimit =`),ctx);
 const full=await window.run(false);
 assert.equal(scans,3);assert.equal(lists,5);assert.equal(workers,1);assert.equal(closed,1);
 assert.equal(full.text.match(/Diagram 1/g).length,3);
 assert.match(full.text,/Slide 4\nDiagram 4\n\nDiagram 5/);
 const fast=await window.run(true);
 assert.equal(scans,4);assert.equal(lists,5);assert.equal(closed,2);
 assert.equal(fast.text,"Slide 1\n\nSlide 2\n\nSlide 3\n\nSlide 4\n\nDiagram 5");
});
