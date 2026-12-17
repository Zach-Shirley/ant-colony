const A=require('../src/sim.js');
const s=A.create(12345);
const t0=Date.now();
for(let sec=1;sec<=240;sec++){ for(let k=0;k<30;k++) A.step(s);
 if(sec%20===0){const c=Array.from(s.stCount);console.log(sec,'n',s.n,'food',s.food.toFixed(1),'deliv',s.stats.delivered.toFixed(0),'brood',s.brood.length,'house',s.housing,'piles',s.piles.length,'st',c.join(' '))}
 s.events.length=0;}
console.log('ms',Date.now()-t0);
