/* Lightweight optional motion enhancements; all content is visible without JS. */
(() => {
 const motion = matchMedia('(prefers-reduced-motion: reduce)');
 const pointer = matchMedia('(hover: hover) and (pointer: fine)');
 const landing = document.querySelector('.knovi-landing');
 if (!landing || !document.documentElement.classList.contains('estudioso-signed-out')) return;
 if ('IntersectionObserver' in window && !motion.matches) {
   const observer = new IntersectionObserver(entries => {
     for (const entry of entries) if (entry.isIntersecting) {
       if (!motion.matches) entry.target.classList.add('craft-seen');
       observer.unobserve(entry.target);
     }
   }, {threshold:.12});
   landing.querySelectorAll('[data-reveal]').forEach(el => observer.observe(el));
 }
 const tilt = landing.querySelector('[data-tilt]');
 if (!tilt) return;
 const replay = document.getElementById('demo-replay');
 if (replay) {
   const syncReplay=()=>{replay.hidden=motion.matches;};
   syncReplay();
   motion.addEventListener?.('change',syncReplay);
   replay.addEventListener('click',()=>{
     if(motion.matches)return;
     // Restart the finite motion on the visual elements, not on their layout.
     tilt.classList.add('motion-reset');
     void tilt.offsetWidth;
     tilt.classList.remove('motion-reset');
   });
 }
 let frame = 0, x = 0, y = 0;
 function reset() {
   cancelAnimationFrame(frame);frame=0;
   tilt.style.removeProperty('--tilt-x');tilt.style.removeProperty('--tilt-y');
 }
 tilt.addEventListener('pointermove', e => {
   if (motion.matches || !pointer.matches || e.pointerType !== 'mouse') return;
   const box = tilt.getBoundingClientRect();
   x = ((e.clientX-box.left)/box.width-.5)*10;
   y = ((e.clientY-box.top)/box.height-.5)*-10;
   if (!frame) frame = requestAnimationFrame(() => {
     frame=0;tilt.style.setProperty('--tilt-x',x+'deg');tilt.style.setProperty('--tilt-y',y+'deg');
   });
 });
 tilt.addEventListener('pointerleave',reset);
 motion.addEventListener?.('change',reset);
 pointer.addEventListener?.('change',reset);
})();
