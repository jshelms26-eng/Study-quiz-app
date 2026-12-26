// Canvas renderer shared by preview/export. Complete captions stay on one scene.
export function wrapText(ctx,text,width,font){
 ctx.font=font;const lines=[];let line='';
 for(const word of text.trim().split(/\s+/)){
  if(ctx.measureText(word).width>width){
   if(line){lines.push(line);line=''}
   for(const char of Array.from(word)){if(line&&ctx.measureText(line+char).width>width){lines.push(line);line=''}line+=char}
  }else if(line&&ctx.measureText(line+' '+word).width>width){lines.push(line);line=word}
  else line+=(line?' ':'')+word;
 }
 if(line)lines.push(line);return lines;
}
export function fitText(ctx,text,width,height,{max=34,min=24,weight=''}={}){
 for(let size=max;size>=min;size--){const font=weight+' '+size+'px sans-serif',lines=wrapText(ctx,text,width,font),step=Math.ceil(size*1.25);if(lines.length*step<=height)return {font,lines,step}}
 throw Error('A scene is too long to fit legibly. Shorten its explanation before exporting.');
}
function drawText(ctx,layout,x,y){ctx.font=layout.font;layout.lines.forEach((line,i)=>ctx.fillText(line,x,y+i*layout.step))}
export function layoutScene(ctx,s){
 const width=(856-24*(s.labels.length-1))/s.labels.length;
 return {title:fitText(ctx,s.title,856,88,{max:38,min:28,weight:'bold'}),body:fitText(ctx,s.body,806,184,{max:32,min:26}),labels:s.labels.map(l=>fitText(ctx,l,width-34,74,{max:23,min:19,weight:'bold'})),width};
}
export function drawScene(ctx,s,l,i,n,t,progress){
 ctx.fillStyle='#101b36';ctx.fillRect(0,0,960,540);
 ctx.fillStyle='#93c5fd';ctx.font='bold 20px sans-serif';ctx.fillText(s.phase.toUpperCase()+'   ·   '+(i+1)+' / '+n,52,45);
 ctx.fillStyle='#fff';drawText(ctx,l.title,52,92);
 const highlight=Math.min(s.labels.length-1,Math.floor(t/Math.max(1,s.seconds)*s.labels.length));
 for(let j=0;j<s.labels.length;j++){
  const x=52+j*(l.width+24);ctx.fillStyle=j===highlight?'#315d9d':'#233653';ctx.fillRect(x,162,l.width,100);
  ctx.fillStyle='#e0f2fe';drawText(ctx,l.labels[j],x+17,198);
  if(j<s.labels.length-1){ctx.fillStyle='#93c5fd';ctx.font='22px sans-serif';ctx.fillText('→',x+l.width+2,220)}
 }
 ctx.fillStyle='#1e293b';ctx.fillRect(52,286,856,200);ctx.fillStyle='#fff';drawText(ctx,l.body,77,325);
 ctx.fillStyle='#ffffff33';ctx.fillRect(52,512,856,6);ctx.fillStyle='#7dd3fc';ctx.fillRect(52,512,856*Math.max(0,Math.min(1,progress)),6);
}
export async function exportLesson(scenes,{active=()=>true,onProgress=()=>{}}={}){
 if(!scenes.length)throw Error('Build a lesson first.');
 const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540;
 if(!canvas.captureStream||!window.MediaRecorder)throw Error('Video export is unavailable in this browser. Use the lesson player or storyboard.');
 const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
 if(!mime)throw Error('No supported video recording format.');
 const ctx=canvas.getContext('2d'),layouts=scenes.map(s=>layoutScene(ctx,s));
 // Target 30 fps for headroom above 24 on capable devices.
 const targetFps=30,frameInterval=1000/targetFps;
 const stream=canvas.captureStream(targetFps),chunks=[];let rec;
 try{rec=new MediaRecorder(stream,{mimeType:mime})}catch(e){stream.getTracks().forEach(t=>t.stop());throw e}
 let raf,started=performance.now(),lastFrame=-Infinity,lastProgress=-1,durations=scenes.map(s=>s.seconds),total=durations.reduce((a,b)=>a+b,0);
 return new Promise((resolve,reject)=>{
 const cleanup=()=>{cancelAnimationFrame(raf);stream.getTracks().forEach(t=>t.stop())};
 rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
 rec.onerror=()=>{cleanup();reject(Error('Recording failed.'))};
 rec.onstop=()=>{cleanup();if(!active())return reject(Error('Export cancelled.'));if(!chunks.length)return reject(Error('No video was recorded.'));resolve({blob:new Blob(chunks,{type:mime}),extension:mime.includes('mp4')?'mp4':'webm'})};
 function frame(now){try{if(!active()){if(rec.state!=='inactive')rec.stop();return}
 const elapsed=(now-started)/1000;if(elapsed>=total){rec.stop();return}
 if(now-lastFrame<frameInterval-2){raf=requestAnimationFrame(frame);return}
 lastFrame=now;
 let i=0,t=elapsed;while(t>=durations[i]&&i<scenes.length-1)t-=durations[i++];
 drawScene(ctx,scenes[i],layouts[i],i,scenes.length,t,elapsed/total);const progress=Math.floor(elapsed/total*100);if(progress!==lastProgress){lastProgress=progress;onProgress(progress)}raf=requestAnimationFrame(frame)
 }catch(e){cleanup();if(rec.state!=='inactive')rec.stop();reject(e)}}
 try{drawScene(ctx,scenes[0],layouts[0],0,scenes.length,0,0);rec.start(500);started=performance.now();frame(started)}catch(e){cleanup();reject(e)}
 });
}
