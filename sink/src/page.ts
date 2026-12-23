// One static page over /metrics: zenflow's v9 measures from live installs. The app's look: paper, ink and mint, glass panels, Geist.
// Colours are the app's own tokens, so the page follows a theme change on its next deploy. `bar` marks data; one series per chart, so no legend.
import { BODY, EYE, FIN, HEAD } from "../../src/components/brand/koi-paths";
import { UI } from "../../src/core/palette";

const vars = (scheme: "light" | "dark") => Object.entries(UI[scheme]).map(([k, v]) => `--${k}:${v}`).join(";");

export const page = () => `<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>zen usage</title>
<link rel=preconnect href="https://fonts.gstatic.com" crossorigin>
<link rel=stylesheet href="https://fonts.googleapis.com/css2?family=Geist:wght@500;600&display=swap">
<style>
:root{color-scheme:light dark;${vars("light")};--shadow:0 1px 2px rgb(28 27 25/.05),0 10px 28px -12px rgb(28 27 25/.13)}
@media(prefers-color-scheme:dark){:root{${vars("dark")};--shadow:none}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;color:var(--foreground);font:500 15px/21px Geist,system-ui,sans-serif;font-variant-numeric:tabular-nums;
 background:radial-gradient(circle at 0 0,var(--glow1),transparent 620px),radial-gradient(circle at 100% 50%,var(--glow2),transparent 520px),var(--background)}
::selection{background:var(--mint);color:var(--mintForeground)}
:focus-visible{outline:2px solid var(--ring);outline-offset:4px;border-radius:8px}
.wrap{max-width:1240px;margin:0 auto;padding:40px 32px 72px}
h1,h2,h3,p,ul,dl,dd{margin:0;padding:0}ul{list-style:none}
h1{font-size:34px;line-height:40px;font-weight:600;letter-spacing:-.02em}
h2{font-size:24px;line-height:30px;font-weight:600;letter-spacing:-.01em;margin:44px 4px 4px}
h3{font-size:19px;line-height:25px;font-weight:500}
.mist{color:var(--mutedForeground)}.intro{max-width:70ch;margin:0 4px 18px;text-wrap:pretty}
header{display:flex;gap:16px;align-items:center;margin:0 4px 28px}header svg{width:56px;height:56px;flex:none}
.panel{background:var(--glass);border:1px solid var(--glassEdge);border-radius:28px;box-shadow:var(--shadow);padding:24px;min-width:0}
.top{display:grid;grid-template-columns:minmax(300px,1fr) 2fr;gap:16px}
.top>div:first-child{display:grid;gap:16px;grid-template-rows:1fr auto}
.hero{font-size:96px;line-height:96px;font-weight:600;letter-spacing:-.04em;margin:20px 0 14px}.hero small{font-size:.5em;letter-spacing:0;margin-left:.04em}
.wait{font-size:34px;line-height:40px;font-weight:600;letter-spacing:-.02em;margin:20px 0 10px;text-wrap:balance}
.totals{display:grid;grid-template-columns:1fr 1fr;padding:0;overflow:hidden}
.totals div{display:flex;flex-direction:column-reverse;padding:16px 24px}.totals div:nth-child(n+3){border-top:1px solid var(--line)}.totals div:nth-child(even){border-left:1px solid var(--line)}
.totals dd{font-size:24px;line-height:30px;font-weight:600;letter-spacing:-.01em}.totals dt{color:var(--mutedForeground)}
/* measures: every percentage on the same 0 to 100 track */
.measures{padding:0;overflow:hidden}.cells{display:grid;grid-template-columns:1fr 1fr;gap:1px 0}
.cell{display:grid;grid-template-columns:1fr auto;gap:4px 24px;align-content:start;padding:20px 24px;box-shadow:0 -1px var(--line)}
@media(min-width:861px){.cell:nth-child(even){border-left:1px solid var(--line)}}
.cell:only-child{grid-column:1/-1}
.cell p{color:var(--mutedForeground);text-wrap:pretty}.cell strong{font-size:24px;line-height:30px;font-weight:600;letter-spacing:-.01em;text-align:right}
.cell .facts{color:var(--mutedForeground);grid-column:1/-1}
.track{grid-column:1/-1;position:relative;height:16px;margin:10px 7px 4px}.track:before{content:"";position:absolute;inset:5px -7px;border-radius:3px;background:var(--btn)}
.track i{position:absolute;top:3px;height:10px;min-width:2px;border-radius:5px;background:var(--bar);opacity:.36}
.track b{position:absolute;top:1px;width:14px;height:14px;margin-left:-7px;border-radius:50%;background:var(--bar);box-shadow:0 0 0 2px var(--card)}
.activity{display:grid;grid-template-columns:2fr 1fr 1fr;gap:16px;margin-top:18px}
/* charts */
.plot{position:relative;height:220px;margin:24px 0 32px 44px;touch-action:pan-y}.plot.tall{height:300px}
.tick{position:absolute;left:0;right:0;border-top:1px solid var(--line);pointer-events:none}.tick span{position:absolute;right:calc(100% + 10px);top:-10px;font-size:13px;line-height:20px;color:var(--mutedForeground)}
.plot svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.slot{position:absolute;top:0;bottom:0}
.slot .bar{position:absolute;bottom:0;left:50%;width:min(24px,100% - 2px);transform:translateX(-50%);border-radius:4px 4px 0 0;background:var(--bar)}
.slot .dot{position:absolute;left:50%;width:10px;height:10px;margin:0 0 -5px -5px;border-radius:50%;background:var(--bar);box-shadow:0 0 0 2px var(--card)}
.slot.on{background:linear-gradient(var(--mutedForeground),var(--mutedForeground)) center/1px 100% no-repeat}.bars .slot.on{background:var(--btn)}
.slot .x{position:absolute;top:calc(100% + 8px);left:50%;transform:translateX(-50%);font-size:13px;line-height:20px;color:var(--mutedForeground);white-space:nowrap}
.slot:last-child .x{left:auto;right:0;transform:none}
.empty{position:absolute;inset:0;display:grid;place-items:center;text-align:center}.empty span{background:var(--mintTint);color:var(--mintInk);border-radius:99px;padding:9px 18px;max-width:42ch}
.hb{margin-top:16px}.hb li{padding:7px 0}.hb div{display:flex;justify-content:space-between;gap:12px}.hb i{display:block;height:8px;margin-top:6px;min-width:2px;border-radius:0 4px 4px 0;background:var(--bar)}.hb .zero i{visibility:hidden}.hb .zero{color:var(--mutedForeground)}
details{color:var(--mutedForeground)}summary{cursor:pointer;width:max-content;padding:6px 0}summary:hover{color:var(--foreground)}
.waiting{box-shadow:0 -1px var(--line)}.waiting>summary{width:auto;padding:18px 24px;font-size:17px;line-height:24px}.waiting .cell{color:var(--foreground)}
.scroll{max-height:260px;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--mutedForeground) transparent}
table{border-collapse:collapse}td,th{padding:5px 28px 5px 0;text-align:left;font-weight:500}th{font-weight:600;color:var(--foreground)}
#tip{position:fixed;z-index:1;pointer-events:none;background:var(--primary);color:var(--primaryForeground);border-radius:14px;padding:8px 14px;white-space:nowrap}#tip b{display:block;font-weight:600}
button{font:600 17px/24px Geist,system-ui,sans-serif;min-height:48px;padding:0 24px;margin-top:20px;border:0;border-radius:99px;background:var(--primary);color:var(--primaryForeground);cursor:pointer}button:hover{opacity:.88}button:active{transform:scale(.97)}
.sk{height:420px}
@media(max-width:1060px){.activity{grid-template-columns:1fr 1fr}.activity>:first-child{grid-column:1/-1}}
@media(max-width:860px){.top,.cells{grid-template-columns:1fr}.plot.tall{height:220px}}
@media(max-width:600px){.wrap{padding:24px 16px 48px}.panel:not(.totals,.measures){padding:20px}.activity{grid-template-columns:1fr}.hero{font-size:80px;line-height:80px}h1{font-size:30px;line-height:36px}}
</style></head><body><div class=wrap>
<header><svg viewBox="0 0 100 100" fill=currentColor aria-hidden=true><path d="${BODY}"/><path d="${FIN}"/><ellipse cx=${HEAD.cx} cy=${HEAD.cy} rx=${HEAD.rx} ry=${HEAD.ry} transform="rotate(${HEAD.rot} ${HEAD.cx} ${HEAD.cy})"/><circle cx=${EYE[0]} cy=${EYE[1]} r=2 fill="var(--background)"/></svg>
<div><h1>zen usage</h1><p class=mist>How the v9 steward’s plans hold up on real phones</p></div></header>
<main id=main aria-busy=true><div class="panel sk" role=status aria-label=Loading></div></main></div>
<div id=tip hidden></div>
<script>
const $=id=>document.getElementById(id);
const fmt=(n,d)=>Number(n).toFixed(d);
const many=(n,one)=>n+' '+one+(n===1?'':'s');
const date=d=>new Date(d*864e5).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const words=s=>{s=s.replace(/_/g,' ').toLowerCase();return s[0].toUpperCase()+s.slice(1)};
const MEASURES=[
 ['late_pct','Late','Ends after its deadline. Lower is better.'],
 ['urgent_late_pct','Urgent late','Late, among work due within 3 days of arriving. Lower is better.'],
 ['soon_late_pct','Soon late','Late, among work due within 3 hours of arriving. Lower is better.'],
 ['last_day_pct','Last day','Ends in its last 24 hours, among work with over 3 days of room. Lower is better.'],
 ['night_pct','Night','Placed outside 07:00 to 23:00. Lower is better.'],
 ['pace_pct','Pace','How far into its window work starts: 0% at arrival, 100% at the deadline.'],
 ['completion_pct','Completion','Past placements marked done. Higher is better.'],
 ['moves_per_event','Moves per event','Other pieces the steward moved each time someone acted. Lower is better.']];
const EVENTS=[['kept','Kept in place'],['moved','Moved by hand'],['system_move','Moved by the steward'],['edited','Edited'],['done','Marked done'],['deleted','Deleted']];
// one install resamples to itself, so its interval would always read as zero width
const range=(x,d,u)=>x.n<2?'1 install, too few for a range':'95% CI '+fmt(x.ci[0],d)+' to '+fmt(x.ci[1],d)+u;
function cell([k,name,note],s){
 const x=s[k],pct=k!=='moves_per_event',d=pct?1:2,u=pct?'%':'';
 return '<li class=cell><h3>'+name+'</h3>'+(x.n?'<strong>'+fmt(x.mean,d)+u+'</strong>':'<span></span>')+'<p style="grid-column:1/-1">'+note+'</p>'
 +(x.n&&pct?'<div class=track>'+(x.n>1?'<i style="left:'+x.ci[0]+'%;width:'+(x.ci[1]-x.ci[0])+'%"></i>':'')+'<b style="left:'+x.mean+'%"></b></div>':'')
 +(x.n?'<div class=facts>'+(x.n>1?many(x.n,'install')+', ':'')+range(x,d,u)+'</div>':'')+'</li>'}
const ticks=(hi,step,u)=>{let h='';for(let v=0;v<=hi;v+=step)h+='<div class=tick style="bottom:'+100*v/hi+'%"><span>'+v+u+'</span></div>';return h};
// slots: {label, v: value text, l: tooltip line, body: mark}; the nearest slot answers the pointer and the arrow keys
const plot=(cls,name,axis,slots,every,over)=>'<div class="plot '+cls+'" tabindex=0 role=group aria-label="'+name+'. Use the arrow keys to read values.">'+axis+(over||'')
 +slots.map((s,i)=>'<div class=slot style="left:'+100*i/slots.length+'%;width:'+100/slots.length+'%"'+(s.v?' data-v="'+s.v+'" data-l="'+s.l+'"':'')+'>'+(s.body||'')+((slots.length-1-i)%every?'':'<span class=x>'+s.label+'</span>')+'</div>').join('')+'</div>';
const table=(head,rows)=>'<details><summary>Show as a table</summary><div class=scroll tabindex=0><table><tr>'+head.map(h=>'<th scope=col>'+h+'</th>').join('')+'</tr>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</table></div></details>';
function perDay(days){
 const max=Math.max(4,...days.map(d=>d.n)),p=10**Math.floor(Math.log10(max/4)),step=[1,2,5,10].map(m=>m*p).find(s=>s*4>=max),hi=step*Math.ceil(max/step);
 return plot('bars','Tasks created per day',ticks(hi,step,''),days.map(d=>({label:date(d.day),v:many(d.n,'task'),l:date(d.day),body:d.n?'<div class=bar style="height:'+100*d.n/hi+'%"></div>':''})),7)}
function perWeek(weeks){
 // at least 12 weeks wide, and a week with no rows keeps its place, so distance is always time
 const end=weeks.length?weeks[weeks.length-1].week:Math.floor(Date.now()/6048e5),start=Math.min(end-11,weeks.length?weeks[0].week:end),by=new Map(weeks.map(w=>[w.week,w]));
 const all=Array.from({length:end-start+1},(_,i)=>by.get(start+i)||{week:start+i,kept_pct:null}),has=w=>w&&w.kept_pct!=null;
 const path=all.map((w,i)=>has(w)?(has(all[i-1])?'L':'M')+(i+.5)*100/all.length+' '+(100-w.kept_pct):'').join('');
 const area=path.split('M').slice(1).map(r=>{const p=r.split('L');return 'M'+p[0].split(' ')[0]+' 100L'+p.join('L')+'L'+p[p.length-1].split(' ')[0]+' 100Z'}).join('');
 const over=path?'<svg viewBox="0 0 100 100" preserveAspectRatio=none aria-hidden=true><path d="'+area+'" fill="var(--bar)" opacity=.12 /><path d="'+path+'" fill=none stroke="var(--bar)" stroke-width=2 stroke-linejoin=round stroke-linecap=round vector-effect=non-scaling-stroke /></svg>':'<div class=empty><span>The weekly line starts with the first judged plan</span></div>';
 return plot('tall','Kept per week',ticks(100,25,'%'),all.map(w=>({label:date(w.week*7),v:has(w)?fmt(w.kept_pct,1)+'% kept':'',l:'Week of '+date(w.week*7)+', '+many(w.installs,'install'),body:has(w)?'<div class=dot style="bottom:'+w.kept_pct+'%"></div>':''})),innerWidth<680?Math.ceil(all.length/4):Math.ceil(all.length/8),over)}
const hbars=items=>{const hi=Math.max(1,...items.map(i=>i[1]));return '<ul class=hb>'+items.map(([l,n])=>'<li'+(n?'':' class=zero')+'><div><span>'+l+'</span><span class=num>'+n+'</span></div><i style="width:'+100*n/hi+'%"></i></li>').join('')+'</ul>'};
function render(m){
 const k=m.summary.kept_pct,ev=m.events||{},ready=MEASURES.filter(r=>m.summary[r[0]].n),waiting=MEASURES.filter(r=>!m.summary[r[0]].n); // a cached /metrics from before a deploy has no events for 5 minutes
 const totals=[[m.installs,m.installs===1?'install':'installs'],[m.active7d,'active in 7 days'],[m.tasksCreated,m.tasksCreated===1?'task created':'tasks created'],[m.tasksCreated7d,'created in 7 days']];
 $('main').innerHTML='<div class=top><div><section class=panel><h3>Kept</h3>'
  +(k.n?'<p class=hero>'+fmt(k.mean,1)+'<small>%</small></p><p>of the steward’s placements stayed where it put them. Higher is better.</p><p class=mist style="margin-top:6px">'+(k.n>1?many(k.n,'install')+', ':'')+range(k,1,'%')+'</p>'
   :'<p class=wait>No plan judged yet</p><p class=mist>This is the share of the steward’s placements left where it put them. The first number arrives when someone keeps or moves one.</p>')
  +'</section><dl class="panel totals">'+totals.map(([n,l])=>'<div><dt>'+l+'</dt><dd>'+n.toLocaleString('en')+'</dd></div>').join('')+'</dl></div>'
  +'<section class=panel><h3>Kept each week</h3>'+perWeek(m.weekly)+table(['Week of','Kept','Installs'],m.weekly.map(w=>[date(w.week*7),w.kept_pct==null?'No data':fmt(w.kept_pct,1)+'%',w.installs]))+'</section></div>'
  +'<h2>Where the work lands</h2><p class="mist intro">Each dot is the mean over installs on a 0 to 100% track, and the band around it is the 95% confidence interval. Deadline and timing measures count work once its planned time has passed.</p><section class="panel measures">'
  +(ready.length?'<ul class=cells>'+ready.map(r=>cell(r,m.summary)).join('')+'</ul>':'')
  +(waiting.length?'<details class=waiting><summary>'+many(waiting.length,'measure')+' waiting for data</summary><ul class=cells>'+waiting.map(r=>cell(r,m.summary)).join('')+'</ul></details>':'')+'</section>'
  +'<h2>Activity</h2><div class=activity><section class=panel><h3>Tasks created, last 30 days</h3>'+perDay(m.createdPerDay)+table(['Day','Created'],m.createdPerDay.map(d=>[date(d.day),d.n]).reverse())+'</section>'
  +'<section class=panel><h3>Tasks by kind</h3>'+(m.kinds.length?hbars(m.kinds.map(x=>[words(x.kind),x.created]).sort((a,b)=>b[1]-a[1])):'<p class=mist style="margin-top:12px">No tasks yet</p>')+'</section>'
  +'<section class=panel><h3>What happened next</h3>'+hbars(EVENTS.map(([e,l])=>[l,ev[e]||0]))+'</section></div>'}
const tip=$('tip');
function show(el,x,y){
 document.querySelectorAll('.slot.on').forEach(s=>s.classList.remove('on'));
 tip.hidden=!el;if(!el)return;
 el.classList.add('on');tip.replaceChildren(Object.assign(document.createElement('b'),{textContent:el.dataset.v}),el.dataset.l);
 tip.style.left=Math.max(8,Math.min(x+14,innerWidth-tip.offsetWidth-8))+'px';tip.style.top=Math.max(8,y-tip.offsetHeight-10)+'px'}
document.addEventListener('pointermove',e=>show(e.target.closest('[data-v]'),e.clientX,e.clientY));
document.addEventListener('pointerleave',()=>show());
document.addEventListener('scroll',()=>show(),true);
document.addEventListener('focusout',()=>show());
document.addEventListener('keydown',e=>{
 if(e.key==='Escape')return show();
 const step={ArrowLeft:-1,ArrowRight:1}[e.key];if(!step||!e.target.matches('.plot'))return;
 const all=[...e.target.querySelectorAll('.slot[data-v]')];if(!all.length)return;e.preventDefault();
 const at=all.findIndex(s=>s.classList.contains('on')),el=all[at<0?all.length-1:Math.max(0,Math.min(all.length-1,at+step))],r=el.getBoundingClientRect();
 show(el,r.left+r.width/2,r.top+24);
 e.target.setAttribute('aria-label',el.dataset.v+', '+el.dataset.l)});
function load(){
 fetch('/metrics').then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(render)
 .catch(()=>{$('main').innerHTML='<section class=panel><h3>The numbers did not load</h3><p class=mist style="margin-top:4px">The sink did not answer. Check your connection, then try again.</p><button onclick=load()>Try again</button></section>'})
 .finally(()=>$('main').setAttribute('aria-busy','false'))}
load();
</script></body></html>`;
