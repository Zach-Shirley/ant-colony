const A=require('../src/sim.js');
const s=A.create(12345);
const T=+process.argv[2]||150;
for(let k=0;k<T*30;k++){A.step(s);s.events.length=0;}
const g=[];for(let y=0;y<A.SURF;y++){let r='';for(let x=28;x<70;x++){const i=y*A.W+x;let c=s.cell[i]===A.STONE?'#':'.';if(s.pf[i]>0.05)c='~';if(s.pf[i]>0.3)c='=';if(s.ph[i]>0.3&&c==='.')c=',';r+=c}g.push(r.split(''))}
for(const p of s.piles){const x=(p.x|0)-28,y=p.y|0;if(x>=0&&x<42)g[y][x]=p.type[0].toUpperCase()}
for(let i=0;i<s.n;i++)if(!s.under[i]){const x=(s.ax[i]|0)-28,y=s.ay[i]|0;if(x>=0&&x<42)g[y][x]=s.carry[i]?'@':(s.role[i]==2?'s':'a')}
console.log(g.map(r=>r.join('')).join('\n'));console.log(s.piles.map(p=>p.type+' '+p.x+','+p.y+' '+p.amt).join(' | '))
