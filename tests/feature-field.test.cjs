const test=require('node:test'),assert=require('node:assert/strict');
const {lineY}=require('../feature-field.js');
test('continuous contour geometry spans all viewport widths without crossings or discontinuities',()=>{
 for(const [w,h] of [[320,640],[390,844],[768,1024],[1365,900],[2560,1440]]){
  for(const phase of [0,.7,2.4,5.8]){
   const pointer={x:w*.77,y:h*.43,power:1};
   for(let base=-220;base<h+220;base+=24){
    for(let x=-12;x<w+12;x+=Math.max(7,Math.floor(w/95))){
     const y=lineY(x,base,w,h,phase,pointer),next=lineY(x,base+24,w,h,phase,pointer);
     assert.ok(Number.isFinite(y));assert.ok(next>y,'adjacent contours cross');
     assert.ok(Math.abs(lineY(x+.5,base,w,h,phase,pointer)-y)<2,'sharp spatial discontinuity');
     assert.ok(Math.abs(lineY(x,base,w,h,phase+.005,pointer)-y)<2,'sharp temporal discontinuity');
    }
   }
  }
 }
});
test('cursor deformation is local, bounded and continuous as pointer strength eases out',()=>{
 const w=1440,h=850,phase=.7,base=430,x=1000;
 const rest=lineY(x,base,w,h,phase,null);
 const ys=[0,.25,.5,.75,1].map(power=>lineY(x,base,w,h,phase,{x:1000,y:370,power}));
 assert.equal(ys[0],rest);assert.ok(Math.abs(ys[4]-rest)>2&&Math.abs(ys[4]-rest)<62);
 for(let i=1;i<ys.length;i++)assert.ok(Math.abs(ys[i]-ys[i-1])<16);
 assert.ok(Math.abs(lineY(0,base,w,h,phase,{x:1400,y:370,power:1})-lineY(0,base,w,h,phase,null))<.01);
});
