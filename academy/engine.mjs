export const day=(date=new Date())=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
export function shiftDay(date,n){let d=new Date(date+'T12:00:00');d.setDate(d.getDate()+n);return day(d)}
export function review(card,rating,today=day()){
 const old=Number(card.interval)||0,interval=rating==='again'?0:rating==='hard'?Math.max(1,Math.round(old*1.2)):rating==='good'?Math.max(1,Math.round(old*2)):Math.max(3,Math.round(old*3));
 return {...card,interval,due:shiftDay(today,interval),reviews:(card.reviews||0)+1};
}
export function record(attempts,id,correct){const a=attempts[id]||{total:0,hits:0};return {...attempts,[id]:{total:a.total+1,hits:a.hits+Number(correct),last:correct}}}
export function priority(items,attempts){return [...items].sort((a,b)=>{const score=q=>{let s=attempts[q.id];return s?(s.hits+1)/(s.total+2)+(s.last===false?-.2:0):.52};return score(a)-score(b)})}
export function summarize(notes){return String(notes).split(/\n+|(?<=[.!?])\s+(?=[A-Z])/).map(s=>s.trim().replace(/^[-*•]\s*/,'')).filter(s=>s.length>=12).slice(0,40)}
export function scenes(notes){const parts=summarize(notes);return parts.slice(0,12).map((p,i)=>{const words=p.split(/\s+/);const short=words.slice(0,9).join(' ');return {title:short+(words.length>9?'…':''),body:p,seconds:Math.max(6,Math.ceil(words.length/2.35)+2)}})}
export function calendarICS(events){const esc=s=>String(s).replace(/\\/g,'\\\\').replace(/\r?\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');const stamp=new Date().toISOString().replace(/[-:]/g,'').split('.')[0]+'Z';return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Knovi//Academic calendar//EN',...events.flatMap(e=>['BEGIN:VEVENT','UID:'+esc(e.id)+'@studyknovi.app','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+e.date.replace(/-/g,''),'DTEND;VALUE=DATE:'+shiftDay(e.date,1).replace(/-/g,''),'SUMMARY:'+esc(e.title),'DESCRIPTION:'+esc(e.kind),'END:VEVENT']),'END:VCALENDAR',''].join('\r\n')}
export function monthDays(year,month){const first=new Date(year,month,1),start=first.getDay(),count=new Date(year,month+1,0).getDate();return [...Array(start).fill(null),...Array.from({length:count},(_,i)=>day(new Date(year,month,i+1)))]}
export function parsePack(raw){const x=JSON.parse(raw);if(x?.format!=='knovi-study-pack-v1'||!Array.isArray(x.cards)||x.cards.length>100||x.cards.some(c=>typeof c.front!=='string'||typeof c.back!=='string'||!c.front.trim()||!c.back.trim()||c.front.length>1000||c.back.length>3000))throw Error('Invalid study pack.');return x.cards.map(c=>({front:c.front,back:c.back}))}
