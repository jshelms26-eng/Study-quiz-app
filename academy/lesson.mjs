// A bounded, structured teaching script. Never fall back to copied notes or truncate a sentence.
export const LESSON_QUESTION = 'Teach the major concept(s) from the attached notes as a short animated lesson. Return exactly 4 to 7 lines, no preamble or Markdown. Each line: KIND | short title | concept label > concept label > optional third label | explanation. KIND is IDEA, WHY, EXAMPLE, or RECAP. Include all four kinds in that order (repeat WHY or EXAMPLE for important concepts). Use two or three meaningful labels (max 24 characters each) that depict a real relationship, comparison, or sequence from the explanation. Titles max 42 characters. Each explanation must be 1 or 2 complete sentences, 55–230 characters, explaining mechanism or reasoning instead of quoting the notes. Give at least one concrete illustrative example with reasoning and a final recall takeaway. Keep claims accurate; distinguish an illustrative example from source facts. Avoid unsupported claims. If there is not enough information to teach safely, explain that instead of inventing a lesson.';
const kinds={IDEA:'Core idea',WHY:'How it works',EXAMPLE:'Worked example',RECAP:'Remember'};
export const readingSeconds=s=>Math.max(9,Math.ceil(s.trim().split(/\s+/).length/1.9)+3);
export function parseLesson(answer,notes=""){
 if(typeof answer!=='string'||answer.length>3000)throw Error('No usable teaching script was returned.');
 const rows=answer.trim().split(/\r?\n/).filter(s=>s.trim());
 if(rows.length<4||rows.length>7)throw Error('The AI did not return a complete lesson. No video was created.');
 const scenes=rows.map(row=>{
  const [kind,title,diagram,body,...extra]=row.split('|').map(x=>x.trim());
  const labels=diagram?.split('>').map(x=>x.trim());
  if(extra.length||!Object.hasOwn(kinds,kind)||!title||title.length>42||!labels||labels.length<2||labels.length>3||labels.some(x=>!x||x.length>24)||new Set(labels).size!==labels.length||!body||!validBody(body))throw Error('The AI returned an incomplete or oversized scene. No video was created.');
  return {kind,phase:kinds[kind],title,labels,body,seconds:readingSeconds(body)};
 });
 const sequence=scenes.map(s=>s.kind).join(' ');
 if(!/^IDEA WHY(?: WHY)* EXAMPLE(?: EXAMPLE)* RECAP$/.test(sequence))throw Error('The script lacked a concept explanation, worked example, or recap. No video was created.');
 const source=notes.toLowerCase().replace(/\s+/g," ");
 if(scenes.some(s=>["WHY","EXAMPLE"].includes(s.kind)&&source.includes(s.body.toLowerCase().replace(/\s+/g," "))))throw Error("The script copied a source passage instead of explaining it. No video was created.");
 if(new Set(scenes.map(s=>s.body.toLowerCase())).size!==scenes.length)throw Error('The script repeats explanations. No video was created.');
 return scenes;
}
export function validBody(s){return typeof s==='string'&&s.trim().length>=55&&s.trim().length<=230&&/[.!?]["'”’)]?$/.test(s.trim())&&!/[\r\n|]/.test(s)}
