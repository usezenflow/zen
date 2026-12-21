// One static page over /metrics: zenflow's v9 measures from live installs. Inline SVG, light and dark, a hover layer and a table view.
// Colors: the dataviz skill's validated default slot 1 and chrome inks (one series per chart, so no legend).
export const page = () => `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>Zen · v9 metrics</title>
<style>
.viz-root{color-scheme:light;--page:#f9f9f9;--surface-1:#fff;--text-primary:#191919;--text-secondary:#666;--grid:#e7e7e7;--axis:#c2c2c2;--ring:rgba(11,11,11,.1);--series-1:#257de0}
@media(prefers-color-scheme:dark){:root:where(:not([data-theme="light"])) .viz-root{color-scheme:dark;--page:#0b0b0b;--surface-1:#191919;--text-primary:#efefef;--text-secondary:#9c9c9c;--grid:#303030;--axis:#474747;--ring:rgba(255,255,255,.1);--series-1:#338ced}}
body{margin:0}
.viz-root{min-height:100vh;padding:24px;background:var(--page);color:var(--text-primary);font:14px/1.4 system-ui,sans-serif;box-sizing:border-box}
h1{font-size:20px;margin:0 0 4px}.sub{color:var(--text-secondary);margin:0 0 20px}
.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin-bottom:12px}
.w{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:12px}
.c{background:var(--surface-1);border:1px solid var(--ring);border-radius:12px;padding:16px;position:relative}
.c h2{font-size:13px;font-weight:500;color:var(--text-secondary);margin:0 0 6px}
.v{font-size:28px;font-weight:600;font-variant-numeric:tabular-nums}.hero .v{font-size:52px}
.ci{color:var(--text-secondary);font-size:12px;font-variant-numeric:tabular-nums}
.note{color:var(--text-secondary);font-size:12px;margin-top:4px}
svg{width:100%;height:auto;display:block;overflow:visible}svg text{fill:var(--text-secondary);font-size:10px}
.hb{display:grid;grid-template-columns:auto 1fr auto;gap:6px 8px;align-items:center;font-size:12px;color:var(--text-secondary);margin-top:4px}.hb i{display:block;height:12px;background:var(--series-1);border-radius:0 4px 4px 0;min-width:2px}.hb b{font-weight:500;color:var(--text-primary);font-variant-numeric:tabular-nums}
.tip{position:absolute;pointer-events:none;background:var(--surface-1);border:1px solid var(--ring);border-radius:8px;padding:4px 8px;font-size:12px;box-shadow:0 2px 8px rgba(0,0,0,.12);display:none;white-space:nowrap}
details{margin-top:8px;color:var(--text-secondary);font-size:12px}table{border-collapse:collapse;margin-top:6px}td,th{padding:2px 10px 2px 0;text-align:right;font-variant-numeric:tabular-nums}th{font-weight:500}
</style>
<div class=viz-root><h1>Zen · v9 metrics</h1><p class=sub id=sub>Loading…</p><div class=g id=tiles></div><div class=w id=charts></div></div>
<script>
const fmt=(n,d=1)=>n==null||Number.isNaN(n)?'–':Number(n).toFixed(d);
const TILES=[
 ['kept_pct','Kept','% of the steward\\'s placements left where it put them',1,'%',true],
 ['late_pct','Late','% of placed work that ends after its deadline',1,'%'],
 ['urgent_late_pct','Urgent late','late, among work due within 3 days of arriving',1,'%'],
 ['soon_late_pct','Soon late','late, among work due within 3 hours',1,'%'],
 ['night_pct','Night','% placed outside 07:00 to 23:00',1,'%'],
 ['last_day_pct','Last day','% ending in its last 24 h, among work with 3+ days of room',1,'%'],
 ['pace_pct','Pace','how far into its window work starts, on average (0% at arrival, 100% at the deadline)',1,'%'],
 ['moves_per_event','Moves per event','other pieces the steward moved per user action',2,''],
 ['completion_pct','Completion','% of passed placements marked done',1,'%'],
];
const tile=(m,s)=>{const [k,t,d,dp,u,hero]=m,x=s[k];return '<div class="c'+(hero?' hero':'')+'"><h2>'+t+'</h2><div class=v>'+fmt(x.mean,dp)+(x.n?u:'')+'</div><div class=ci>'+(x.n?'95% CI '+fmt(x.ci[0],dp)+'–'+fmt(x.ci[1],dp)+' · '+x.n+' installs':'no installs yet')+'</div><div class=note>'+d+'</div></div>'};
const W=340,H=150,L=30,B=20,T=8;
function axisY(hi,fmtv){return [0,.5,1].map(f=>{const y=T+(H-B-T)*(1-f);return '<line x1='+L+' x2='+W+' y1='+y+' y2='+y+' stroke="var(--grid)"/><text x='+(L-4)+' y='+(y+3)+' text-anchor=end>'+fmtv(hi*f)+'</text>'}).join('')}
function hbars(items){if(!items.length)return '<p class=note>None yet</p>';const hi=Math.max(...items.map(i=>i.n));
 return '<div class=hb>'+items.sort((a,b)=>b.n-a.n).map(i=>'<span>'+i.l+'</span><span data-tip="'+i.l+': '+i.n+' created"><i style="width:'+(100*i.n/hi)+'%"></i></span><b>'+i.n+'</b>').join('')+'</div>'}
function card(title,svg,rows,head){return '<div class=c><h2>'+title+'</h2>'+svg+'<div class=tip></div><details><summary>Table</summary><table><tr>'+head.map(h=>'<th>'+h+'</th>').join('')+'</tr>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</table></details></div>'}
const dayLabel=d=>new Date(d*864e5).toISOString().slice(5,10);
const weekLabel=w=>new Date(w*6048e5).toISOString().slice(5,10);
function bars(pts){const hi=Math.max(1,...pts.map(p=>p.n)),bw=(W-L)/pts.length;
 return '<svg viewBox="0 0 '+W+' '+H+'" data-kind=bars>'+axisY(hi,v=>Math.round(v))+pts.map((p,i)=>{const h=(H-B-T)*p.n/hi,x=L+i*bw+1,y=H-B-h;
 return '<path d="M'+x+' '+(H-B)+'V'+(y+Math.min(4,h))+(h>0?'q0 -'+Math.min(4,h)+' '+Math.min(4,h)+' -'+Math.min(4,h)+'h'+Math.max(0,bw-2-2*Math.min(4,h))+'q'+Math.min(4,h)+' 0 '+Math.min(4,h)+' '+Math.min(4,h):'')+'V'+(H-B)+'Z" fill="var(--series-1)"/><rect x='+(L+i*bw)+' y='+T+' width='+bw+' height='+(H-B-T)+' fill=transparent data-tip="'+dayLabel(p.day)+': '+p.n+' created"/>'+(i%7==0?'<text x='+(x+bw/2)+' y='+(H-6)+' text-anchor=middle>'+dayLabel(p.day)+'</text>':'')}).join('')+'<line x1='+L+' x2='+W+' y1='+(H-B)+' y2='+(H-B)+' stroke="var(--axis)"/></svg>'}
function line(pts){const ok=pts.filter(p=>p.kept_pct!=null);if(!ok.length)return '<p class=note>No reviewed placements yet</p>';
 const x=i=>L+8+(W-L-16)*(pts.length>1?i/(pts.length-1):.5),y=v=>T+(H-B-T)*(1-v/100);
 const path=pts.map((p,i)=>p.kept_pct==null?null:[x(i),y(p.kept_pct)]).filter(Boolean);
 return '<svg viewBox="0 0 '+W+' '+H+'" data-kind=line>'+axisY(100,v=>Math.round(v)+'%')+'<polyline fill=none stroke="var(--series-1)" stroke-width=2 stroke-linejoin=round points="'+path.map(p=>p.join(',')).join(' ')+'"/>'
 +pts.map((p,i)=>(p.kept_pct==null?'':'<circle cx='+x(i)+' cy='+y(p.kept_pct)+' r=4 fill="var(--series-1)" stroke="var(--surface-1)" stroke-width="2"/>')+'<rect x='+(x(i)-(W-L)/pts.length/2)+' y='+T+' width='+((W-L)/pts.length)+' height='+(H-B-T)+' fill=transparent data-tip="week of '+weekLabel(p.week)+': '+(p.kept_pct==null?'–':fmt(p.kept_pct)+'% kept')+' · '+p.installs+' installs"/><text x='+x(i)+' y='+(H-6)+' text-anchor=middle>'+weekLabel(p.week)+'</text>').join('')+'</svg>'}
fetch('/metrics').then(r=>r.json()).then(m=>{
 sub.textContent=m.installs+' installs · '+m.active7d+' active in 7 days · '+m.tasksCreated+' tasks created ('+m.tasksCreated7d+' in 7 days) · each measure is the mean over installs';
 tiles.innerHTML=TILES.map(t=>tile(t,m.summary)).join('');
 charts.innerHTML=card('Tasks created per day, last 30 days',bars(m.createdPerDay),m.createdPerDay.map(p=>[dayLabel(p.day),p.n]),['day','created'])
  +card('Kept % per week',line(m.weekly),m.weekly.map(p=>[weekLabel(p.week),fmt(p.kept_pct),p.installs]),['week','kept %','installs'])
  +card('Tasks created by kind',hbars(m.kinds.map(k=>({l:k.kind.replace('_',' ').toLowerCase(),n:k.created}))),m.kinds.map(k=>[k.kind,k.created]),['kind','created']);
 for(const c of document.querySelectorAll('.c')){const tip=c.querySelector('.tip');if(!tip)continue;
  c.addEventListener('pointermove',e=>{const t=e.target.closest('[data-tip]');if(!t){tip.style.display='none';return}const r=c.getBoundingClientRect();tip.textContent=t.dataset.tip;tip.style.display='block';tip.style.left=Math.min(e.clientX-r.left+12,r.width-tip.offsetWidth-4)+'px';tip.style.top=(e.clientY-r.top-28)+'px'});
  c.addEventListener('pointerleave',()=>tip.style.display='none')}
}).catch(()=>{sub.textContent='Could not load /metrics'});
</script>`;
