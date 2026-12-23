// One static page over /metrics: zenflow's v9 measures from live installs. Follows DESIGN.md: paper and ink, hairlines, Lexend for numbers only.
// Koi (--data) marks data and nothing else; #e0693c passes the dataviz palette check on both papers. One series per chart, so no legend.
import { BODY, EYE, FIN, HEAD } from "../../src/components/brand/koi-paths";

export const page = () => `<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>zen usage</title>
<link rel=preconnect href="https://fonts.gstatic.com" crossorigin>
<link rel=stylesheet href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500&family=Lexend:wght@200;300&display=swap">
<style>
:root{color-scheme:light dark;--paper:#fff;--ink:#0d0d0f;--mist:#676d7a;--line:#e1e5ec;--chip:#f1f3f7;--data:#e0693c;--wash:rgba(224,105,60,.24)}
@media(prefers-color-scheme:dark){:root{--paper:#0d0d0f;--ink:#f2f3f5;--mist:#9a9da5;--line:#2a2c31;--chip:#1a1b1f;--wash:rgba(224,105,60,.36)}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font:400 15px/1.5 "Be Vietnam Pro",system-ui,sans-serif}
::selection{background:var(--wash)}
:focus-visible{outline:2px solid var(--ink);outline-offset:4px;border-radius:4px}
.wrap{max-width:1200px;margin:0 auto;padding:40px 32px 64px}
h1,h2,h3,p,ul,dl,dd{margin:0;padding:0}ul{list-style:none}
h1,h2{font:300 28px/34px Lexend,system-ui,sans-serif;letter-spacing:-.02em;text-wrap:balance}
h3{font-size:17px;line-height:24px;font-weight:500}
.mist{color:var(--mist)}.num{font-variant-numeric:tabular-nums}
header{display:flex;flex-wrap:wrap;gap:24px 48px;align-items:center;justify-content:space-between}
.brand{display:flex;gap:14px;align-items:center}.brand svg{width:48px;height:48px;flex:none}
.totals{display:flex;flex-wrap:wrap;gap:16px 40px}.totals div{display:flex;flex-direction:column-reverse}
.totals dd{font:200 34px/38px Lexend,system-ui,sans-serif;letter-spacing:-.02em}.totals dt{color:var(--mist)}
section{border-top:1px solid var(--line);margin-top:40px;padding-top:36px}
.intro{max-width:65ch;margin:6px 0 28px}
.kept{display:grid;grid-template-columns:minmax(260px,1fr) 2fr;gap:32px 64px}
.hero{font:200 88px/1 Lexend,system-ui,sans-serif;letter-spacing:-.04em;margin:28px 0 12px}.hero small{font-size:.5em;margin-left:.06em}
.wait{font:200 34px/40px Lexend,system-ui,sans-serif;letter-spacing:-.02em;margin:28px 0 12px}
/* measures: every percentage on one 0 to 100 scale */
.row{display:grid;grid-template-columns:minmax(260px,1fr) minmax(220px,1.3fr) 190px;gap:4px 40px;align-items:center;padding:14px 0;border-bottom:1px solid var(--line)}
.row:last-child{border-bottom:0}.row.scale{padding:0 0 6px;color:var(--mist);font-size:13px}
.scale span{display:flex;justify-content:space-between;grid-column:2}
.track{position:relative;height:24px}.track:before{content:"";position:absolute;inset:11px 0 auto;height:2px;border-radius:1px;background:var(--line)}
.track i{position:absolute;top:8px;height:8px;min-width:2px;border-radius:4px;background:var(--wash)}
.track b{position:absolute;top:6px;width:12px;height:12px;margin-left:-6px;border-radius:50%;background:var(--data);box-shadow:0 0 0 2px var(--paper)}
.val{text-align:right}.val strong{display:block;font:300 24px/30px Lexend,system-ui,sans-serif;letter-spacing:-.02em}.val span,.row p{color:var(--mist);font-size:14px;text-wrap:pretty}.val span{display:block}
.waiting{margin-top:16px}.waiting .row{color:var(--ink)}
.activity{display:grid;grid-template-columns:1.7fr 1fr 1fr;gap:40px 56px}
/* charts */
.plot{position:relative;height:200px;margin:20px 0 28px 44px;touch-action:pan-y}
.plot.tall{height:240px}
.tick{position:absolute;left:0;right:0;border-top:1px solid var(--line);pointer-events:none}.tick span{position:absolute;right:calc(100% + 10px);top:-10px;font-size:13px;line-height:20px;color:var(--mist);font-variant-numeric:tabular-nums}
.plot svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.slot{position:absolute;top:0;bottom:0}
.slot .bar{position:absolute;bottom:0;left:50%;width:min(24px,100% - 2px);transform:translateX(-50%);border-radius:4px 4px 0 0;background:var(--data)}
.slot .dot{position:absolute;left:50%;width:10px;height:10px;margin:0 0 -5px -5px;border-radius:50%;background:var(--data);box-shadow:0 0 0 2px var(--paper)}
.slot.on{background:linear-gradient(var(--mist),var(--mist)) center/1px 100% no-repeat}.bars .slot.on{background:var(--chip)}
.slot .x{position:absolute;top:calc(100% + 6px);left:50%;transform:translateX(-50%);font-size:13px;line-height:20px;color:var(--mist);white-space:nowrap}
.slot:last-child .x{left:auto;right:0;transform:none}
.empty{position:absolute;inset:0;display:grid;place-items:center;text-align:center;color:var(--mist)}.empty span{background:var(--paper);padding:6px 14px;max-width:42ch}
.hb{margin-top:20px}.hb li{padding:5px 0}.hb div{display:flex;justify-content:space-between;gap:12px}.hb i{display:block;height:8px;margin-top:4px;min-width:2px;border-radius:0 4px 4px 0;background:var(--data)}.hb .zero i{visibility:hidden}.hb .zero{color:var(--mist)}
details{font-size:14px;color:var(--mist)}summary{cursor:pointer;width:max-content;padding:4px 0}summary:hover{color:var(--ink)}
.scroll{max-height:260px;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--mist) transparent}
table{border-collapse:collapse}td,th{padding:4px 24px 4px 0;text-align:left;font-weight:400;font-variant-numeric:tabular-nums}th{font-weight:500;color:var(--ink)}
#tip{position:fixed;z-index:1;pointer-events:none;background:var(--ink);color:var(--paper);border-radius:10px;padding:6px 12px;font-size:14px;line-height:20px;white-space:nowrap}#tip b{display:block;font-weight:500}
button{font:500 15px/1 "Be Vietnam Pro",system-ui,sans-serif;min-height:44px;padding:0 22px;margin-top:20px;border:0;border-radius:99px;background:var(--ink);color:var(--paper);cursor:pointer}button:hover{opacity:.86}button:active{opacity:.7}
.sk{height:240px;border-radius:10px;background:var(--chip)}
@media(max-width:960px){.activity{grid-template-columns:1fr 1fr}.activity>:first-child{grid-column:1/-1}.kept{grid-template-columns:1fr}}
@media(max-width:680px){.wrap{padding:24px 20px 48px}.totals{display:grid;grid-template-columns:auto auto;gap:16px 40px}.row>div:empty{display:none}.activity{grid-template-columns:1fr}.row{grid-template-columns:1fr auto;gap:4px 20px}.row .track{grid-column:1/-1;grid-row:2;margin:0 6px}.row.scale{display:none}.hero{font-size:72px}}
</style></head><body><div class=wrap>
<header><div class=brand><svg viewBox="0 0 100 100" fill=currentColor aria-hidden=true><path d="${BODY}"/><path d="${FIN}"/><ellipse cx=${HEAD.cx} cy=${HEAD.cy} rx=${HEAD.rx} ry=${HEAD.ry} transform="rotate(${HEAD.rot} ${HEAD.cx} ${HEAD.cy})"/><circle cx=${EYE[0]} cy=${EYE[1]} r=2 fill="var(--paper)"/></svg>
<div><h1>zen usage</h1><p class=mist>How the v9 steward’s plans hold up on real phones</p></div></div><dl class=totals id=totals></dl></header>
<main id=main aria-busy=true><section aria-label=Loading><div class=sk></div></section><section aria-hidden=true><div class=sk></div></section></main></div>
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
function row([k,name,note],s){
 const x=s[k],pct=k!=='moves_per_event',d=pct?1:2,u=pct?'%':'';
 return '<li class=row><div><h3>'+name+'</h3><p>'+note+'</p></div>'
 +(pct?'<div class=track'+(x.n?' data-v="'+fmt(x.mean,1)+'%" data-l="'+range(x,1,'%')+'"':'')+'>'+(x.n>1?'<i style="left:'+x.ci[0]+'%;width:'+(x.ci[1]-x.ci[0])+'%"></i>':'')+(x.n?'<b style="left:'+x.mean+'%"></b>':'')+'</div>':'<div></div>')
 +'<div class="val num">'+(x.n?'<strong>'+fmt(x.mean,d)+u+'</strong><span>'+many(x.n,'install')+'</span>'+(x.n>1?'<span>'+range(x,d,u)+'</span>':''):'')+'</div></li>'}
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
 const over=path?'<svg viewBox="0 0 100 100" preserveAspectRatio=none aria-hidden=true><path d="'+path+'" fill=none stroke="var(--data)" stroke-width=2 stroke-linejoin=round stroke-linecap=round vector-effect=non-scaling-stroke /></svg>':'<div class=empty><span>The weekly line starts with the first judged plan</span></div>';
 return plot('tall','Kept per week',ticks(100,25,'%'),all.map(w=>({label:date(w.week*7),v:has(w)?fmt(w.kept_pct,1)+'% kept':'',l:'Week of '+date(w.week*7)+', '+many(w.installs,'install'),body:has(w)?'<div class=dot style="bottom:'+w.kept_pct+'%"></div>':''})),innerWidth<680?Math.ceil(all.length/4):Math.ceil(all.length/8),over)}
const hbars=items=>{const hi=Math.max(1,...items.map(i=>i[1]));return '<ul class=hb>'+items.map(([l,n])=>'<li'+(n?'':' class=zero')+'><div><span>'+l+'</span><span class=num>'+n+'</span></div><i style="width:'+100*n/hi+'%"></i></li>').join('')+'</ul>'};
function render(m){
 const k=m.summary.kept_pct,ev=m.events||{},ready=MEASURES.filter(r=>m.summary[r[0]].n),waiting=MEASURES.filter(r=>!m.summary[r[0]].n); // a cached /metrics from before a deploy has no events for 5 minutes
 $('totals').innerHTML=[[m.installs,m.installs===1?'install':'installs'],[m.active7d,'active in 7 days'],[m.tasksCreated,m.tasksCreated===1?'task created':'tasks created'],[m.tasksCreated7d,'created in 7 days']].map(([n,l])=>'<div><dt>'+l+'</dt><dd>'+n.toLocaleString('en')+'</dd></div>').join('');
 $('main').innerHTML='<section class=kept><div><h2>Kept</h2>'
  +(k.n?'<p class=hero>'+fmt(k.mean,1)+'<small>%</small></p><p>of the steward’s placements stayed where it put them. Higher is better.</p><p class="mist num">'+(k.n>1?many(k.n,'install')+', ':'')+range(k,1,'%')+'</p>'
   :'<p class=wait>No plan judged yet</p><p class=mist>This is the share of the steward’s placements left where it put them. The first number arrives when someone keeps or moves one.</p>')
  +'</div><div><h3>Kept each week</h3>'+perWeek(m.weekly)+table(['Week of','Kept','Installs'],m.weekly.map(w=>[date(w.week*7),w.kept_pct==null?'No data':fmt(w.kept_pct,1)+'%',w.installs]))+'</div></section>'
  +'<section><h2>Where the work lands</h2><p class="mist intro">Each dot is the mean over installs, and the band around it is the 95% confidence interval. Deadline and timing measures count work with a deadline once its planned time has passed.</p>'
  +(ready.some(r=>r[0]!=='moves_per_event')?'<div class="row scale" aria-hidden=true><span><span>0%</span><span>50%</span><span>100%</span></span></div>':'')
  +'<ul>'+ready.map(r=>row(r,m.summary)).join('')+'</ul>'
  +(waiting.length?'<details class=waiting><summary>'+many(waiting.length,'measure')+' waiting for data</summary><ul>'+waiting.map(r=>row(r,m.summary)).join('')+'</ul></details>':'')+'</section>'
  +'<section><h2 style="margin-bottom:28px">Activity</h2><div class=activity><div><h3>Tasks created, last 30 days</h3>'+perDay(m.createdPerDay)+table(['Day','Created'],m.createdPerDay.map(d=>[date(d.day),d.n]).reverse())+'</div>'
  +'<div><h3>Tasks by kind</h3>'+(m.kinds.length?hbars(m.kinds.map(x=>[words(x.kind),x.created]).sort((a,b)=>b[1]-a[1])):'<p class=mist>No tasks yet</p>')+'</div>'
  +'<div><h3>What happened next</h3>'+hbars(EVENTS.map(([e,l])=>[l,ev[e]||0]))+'</div></div></section>'}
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
 .catch(()=>{$('main').innerHTML='<section><h2>The numbers did not load</h2><p class=mist style="margin-top:6px">The sink did not answer. Check your connection, then try again.</p><button onclick=load()>Try again</button></section>'})
 .finally(()=>$('main').setAttribute('aria-busy','false'))}
load();
</script></body></html>`;
