const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');const fs=require('node:fs');const path=require('node:path');
const root=path.join(__dirname,'..');
test('notes importer stays outside the surrounding textarea label and reads selected text',async()=>{
 function node(tag){return {tag,children:[],classList:{add(){},remove(){}},handlers:{},querySelector(){return null},setAttribute(){},prepend(...children){this.children.unshift(...children);children.forEach(c=>c.parentNode=this)},append(...children){this.children.push(...children);children.forEach(c=>c.parentNode=this)},before(n){this.beforeNode=n},addEventListener(e,f){this.handlers[e]=f},dispatchEvent(e){this.lastEvent=e},isConnected:true}}
 const field=node('textarea'),label=node('label');field.id='ac-notes';field.value='';field.maxLength=50000;field.closest=()=>label;
 const window={estudiosoAccount:()=> 'local-test'};vm.runInNewContext(fs.readFileSync(path.join(root,'notes.js'),'utf8'),{window,document:{createElement:node},Event:class{constructor(type){this.type=type}},setTimeout,clearTimeout});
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
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');assert.match(html,/notes\.js\?v=4/);assert.match(html,/workspace\.css\?v=uploadfix1/);
});
