import test from 'node:test';
import assert from 'node:assert/strict';
import {parseLesson,validBody,readingSeconds} from './lesson.mjs';
import {layoutScene,drawScene,wrapText} from './video.mjs';
const script=[
 'IDEA | Energy transfer | ATP > Cell work | ATP transfers energy to cellular processes by coupling energy release with work.',
 'WHY | How ATP supports work | ATP breakdown > Energy transfer | Breaking down ATP can release usable energy when the reaction is coupled to cellular work.',
 'EXAMPLE | Muscle contraction | ATP > Muscle movement | For example, a muscle cell uses ATP to power the cycle that lets muscle fibers contract.',
 'RECAP | What to remember | ATP > Cellular work | Remember that ATP is an energy carrier rather than a long-term energy storage molecule.'
].join('\n');
test('requires an idea, mechanism, worked example, recap and complete sentences',()=>{
 const s=parseLesson(script);assert.equal(s.length,4);assert.equal(s[2].phase,'Worked example');assert.ok(s.every(x=>x.seconds>=readingSeconds(x.body)));
 for(const bad of [script.split('\n').slice(0,3).join('\n'),script.replace('WHY','IDEA'),script.replace('work.','work'),script.replace('ATP > Cell work','ATP > ATP'),script.replace('ATP transfers energy','X'.repeat(250))])assert.throws(()=>parseLesson(bad));
 assert.equal(validBody('Incomplete explanation'),false);
});
test('complete captions and all labels are drawn on every frame without text clipping',()=>{
 const calls=[];const ctx={font:'',measureText(s){return {width:s.length*Number(this.font.match(/(\d+)px/)[1])*.65}},fillRect(){},fillText(s,x,y){calls.push({s,x,y,w:this.measureText(s).width})}};
 for(const s of parseLesson(script)){
 const l=layoutScene(ctx,s);
 for(const t of [0,s.seconds/2,s.seconds-.01]){
 calls.length=0;drawScene(ctx,s,l,0,4,t,.1);
 assert.deepEqual(calls.slice(-l.body.lines.length).map(x=>x.s).join(' '),s.body);
 assert.ok(calls.every(c=>c.x+c.w<=960&&c.y<=486));
 }
 }
 const long='W'.repeat(70);assert.equal(wrapText(ctx,long,180,'28px sans-serif').join(''),long);
 const crowded={...parseLesson(script)[0],body:'W'.repeat(999)+'.'};
 assert.throws(()=>layoutScene(ctx,crowded),/fit legibly/);
});
