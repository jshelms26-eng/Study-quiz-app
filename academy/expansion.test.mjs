import test from 'node:test';
import assert from 'node:assert/strict';
import {GEOGRAPHY,GEO_TOPICS} from './geography.mjs';
import {DIAGRAMS} from './diagrams.mjs';
import {EXTRA} from '../scioly/extra.mjs';
import {EVENTS,BY_EVENT} from '../scioly/catalog.mjs';
test('geography has 70 stable unique explained questions across five topics',()=>{
 assert.equal(GEOGRAPHY.length,70);assert.equal(new Set(GEOGRAPHY.map(q=>q.id)).size,70);assert.equal(GEO_TOPICS.length,5);
 for(const q of GEOGRAPHY){assert.equal(new Set(q.choices).size,4);assert.ok(q.choices.includes(q.answer));assert.ok(q.explain&&q.prompt);}
});
test('all 16 diagrams have valid visible marker coordinates and every marker is assessed',()=>{
 assert.equal(DIAGRAMS.length,16);assert.equal(new Set(DIAGRAMS.map(x=>x.id)).size,16);
 for(const d of DIAGRAMS){assert.equal(d.spots.length,4);assert.equal(new Set(d.questions.map(q=>q[0])).size,4);for(const [x,y,label] of d.spots){assert.ok(x>=0&&x<=400&&y>=0&&y<=260&&label,d.id)}}
});
test('all 32 science olympiad events receive new reasoning practice',()=>{
 assert.equal(EXTRA.length,68);
 for(const e of EVENTS)assert.ok(EXTRA.filter(q=>q.event===e.id).length>=2,e.id);
 for(const q of EXTRA)assert.ok(BY_EVENT[q.event].topics.includes(q.topic));
});
