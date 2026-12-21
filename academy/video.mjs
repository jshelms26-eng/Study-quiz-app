// Local captioned motion graphics. No network, no third-party rendering.
// Speech synthesis belongs to the interactive player; it is not capturable by MediaRecorder.
export async function exportLesson(scenes,{active=()=>true,onProgress=()=>{}}={}){
 if(!scenes.length)throw Error('Build a lesson first.');
 const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540;
 if(!canvas.captureStream||!window.MediaRecorder)throw Error('Video export is unavailable in this browser. Try a desktop browser or use the storyboard.');
 const mime=['video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm','video/mp4'].find(t=>MediaRecorder.isTypeSupported(t));
 if(!mime)throw Error('No supported video recording format.');
 const ctx=canvas.getContext('2d'),stream=canvas.captureStream(24),rec=new MediaRecorder(stream,{mimeType:mime}),chunks=[];
 let raf,started=performance.now(),durations=scenes.map(s=>Math.max(6,s.seconds)),total=durations.reduce((a,b)=>a+b,0);
 const wrap=(s,width,font)=>{ctx.font=font;let lines=[],line='';for(const word of s.split(/\s+/)){if(line&&ctx.measureText(line+' '+word).width>width){lines.push(line);line=word}else line+=(line?' ':'')+word}if(line)lines.push(line);return lines};
 return new Promise((resolve,reject)=>{
 const cleanup=()=>{cancelAnimationFrame(raf);stream.getTracks().forEach(t=>t.stop())};
 rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
 rec.onerror=()=>{cleanup();reject(Error('Recording failed.'))};
 rec.onstop=()=>{cleanup();if(!active())return reject(Error('Export cancelled.'));resolve({blob:new Blob(chunks,{type:mime}),extension:mime.includes('mp4')?'mp4':'webm'})};
 function frame(now){if(!active()){if(rec.state!=='inactive')rec.stop();return}
 let elapsed=(now-started)/1000;if(elapsed>=total){rec.stop();return}
 let i=0,t=elapsed;while(t>=durations[i]&&i<scenes.length-1)t-=durations[i++];
 const s=scenes[i],g=ctx.createLinearGradient(0,0,960,540);g.addColorStop(0,'#101b36');g.addColorStop(1,'#312e81');ctx.fillStyle=g;ctx.fillRect(0,0,960,540);
 ctx.fillStyle='#818cf844';ctx.beginPath();ctx.arc(820+Math.sin(t)*50,125+Math.cos(t)*30,150+Math.sin(t*.7)*25,0,Math.PI*2);ctx.fill();
 ctx.fillStyle='#c7d2fe';ctx.font='22px sans-serif';ctx.fillText('KNOVI  ·  SCENE '+(i+1)+' / '+scenes.length,52,55);
 const alpha=Math.min(1,t*3);ctx.globalAlpha=alpha;ctx.fillStyle='white';const title=wrap(s.title,855,'bold 38px sans-serif');title.slice(0,3).forEach((l,j)=>ctx.fillText(l,52,110+j*44,855)); 
 const top=125+Math.min(title.length,3)*44;const lines=wrap(s.body,855,'27px sans-serif');const per=Math.max(1,Math.floor((485-top)/34)),pages=Math.ceil(lines.length/per),p=Math.min(pages-1,Math.floor(t/durations[i]*pages));lines.slice(p*per,(p+1)*per).forEach((l,j)=>ctx.fillText(l,52,top+34*j,855));ctx.globalAlpha=1;
 ctx.fillStyle='#ffffff44';ctx.fillRect(52,506,856,5);ctx.fillStyle='#a5b4fc';ctx.fillRect(52,506,856*elapsed/total,5);onProgress(Math.floor(elapsed/total*100));raf=requestAnimationFrame(frame)
 }
 try{rec.start(500);frame(started)}catch(e){cleanup();reject(e)}
 });
}
