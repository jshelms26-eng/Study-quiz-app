try { const t=localStorage.getItem("estudioso.theme"); if(["light","dark","system"].includes(t))document.documentElement.dataset.theme=t; }catch(_){}
