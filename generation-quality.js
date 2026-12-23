/* Structural checks for AI response display. Does not verify factual correctness or change provider prompts. */
(function(root){
  "use strict";
  const text=(v,max)=>typeof v==="string"&&v.trim()&&v.trim().length<=max?v.trim():"";
  const norm=v=>String(v??"").normalize("NFC").toLowerCase().replace(/\s+/g," ").trim().replace(/[?.!]$/,"");
  // Do not discard distinct mathematical options like −2 and 2 or chemical symbols Co and CO.
  const choiceKey=v=>{
    const s=v.normalize("NFC").replace(/\s+/g," ").trim().replace(/−/g,"-");
    return /\s/.test(s)?s.toLowerCase():s;
  };
  const meaningful=(v,answer)=>!!v&&norm(v)!==norm(answer)&&!/^review (?:the|your) (?:related |class )?(?:idea|notes|material)/i.test(v);
  function questions(items,count,type){
    if(!Array.isArray(items)||!Number.isInteger(count)||count<1||count>30)return [];
    const seen=new Set(),out=[];
    for(const raw of items){
      if(out.length>=count)break;
      const question=text(raw?.question,800),answer=text(raw?.answer,400),explanation=text(raw?.explanation,1500);
      if(!question||!answer||!meaningful(explanation,answer)||norm(question)===norm(answer)||!Array.isArray(raw.options))continue;
      const opts=raw.options.map(o=>text(o,400));
      if(opts.some(o=>!o)||new Set(opts.map(choiceKey)).size!==opts.length||!opts.includes(answer))continue;
      const tf=opts.length===2&&opts.includes("True")&&opts.includes("False"),mc=opts.length===4;
      if(!(type==="Mixed"?tf||mc:type==="True / False"?tf:type==="Multiple Choice"?mc:tf||mc))continue;
      const key=norm(question);if(!key||seen.has(key))continue;
      seen.add(key);out.push({...raw,question,answer,explanation,options:opts});
    }
    return out;
  }
  function cards(items,count){
    if(!Array.isArray(items)||!Number.isInteger(count)||count<1||count>20)return [];
    const out=[],seen=new Set();
    for(const raw of items){
      if(out.length>=count)break;
      const front=text(raw?.front,300),back=text(raw?.back,1000),key=norm(front);
      if(!front||!back||!key||key===norm(back)||seen.has(key))continue;
      seen.add(key);out.push({front,back});
    }
    return out;
  }
  const api=Object.freeze({questions,cards});
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.knoviGenerationQuality=api;
})(typeof globalThis!=="undefined"?globalThis:this);
