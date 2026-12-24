// One static page over /metrics: how zen's plans hold up on real phones. The app's look: paper, ink and mint, glass panels, Geist.
// Colours are the app's own tokens, so the page follows a theme change on its next deploy. `bar` marks data; one series per chart, so no legend.
import { BODY, EYE, FIN, HEAD } from "../../src/components/brand/koi-paths";
import { UI } from "../../src/core/palette";
import { RANGES } from "./metrics";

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
.totals div{display:flex;flex-direction:column-reverse;justify-content:flex-end;padding:16px 24px}.totals div:nth-child(n+3){border-top:1px solid var(--line)}.totals div:nth-child(even){border-left:1px solid var(--line)}
.totals dd{font-size:24px;line-height:30px;font-weight:600;letter-spacing:-.01em}.totals dt{color:var(--mutedForeground)}.totals dt span{display:block;font-size:13px;line-height:18px}
/* measures: each trend on the same 0 to 100 track */
.measures{padding:0;overflow:hidden}.cells{display:grid;grid-template-columns:1fr 1fr;gap:1px 0}
.cell{display:grid;grid-template-columns:1fr auto;gap:4px 24px;align-content:start;padding:20px 24px;box-shadow:0 -1px var(--line)}
@media(min-width:861px){.cell:nth-child(even){border-left:1px solid var(--line)}}
.cell:only-child{grid-column:1/-1}
.cell p{color:var(--mutedForeground);text-wrap:pretty}.cell strong{font-size:24px;line-height:30px;font-weight:600;letter-spacing:-.01em;text-align:right}
.cell .facts{color:var(--mutedForeground);grid-column:1/-1}
.spark{grid-column:1/-1;height:44px;margin:12px 0 4px;border-bottom:1px solid var(--line)}.spark svg{display:block;width:100%;height:100%;overflow:visible}
.up{color:var(--success)}.down{color:var(--destructive)}
.bar-row{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin:0 4px 16px}
.seg{display:flex;padding:4px;border-radius:99px;background:var(--btn)}.seg button{font-size:15px;line-height:20px;font-weight:500;min-height:44px;margin:0;padding:0 18px;background:none;color:var(--mutedForeground);white-space:nowrap}
.seg button[aria-pressed=true]{background:var(--primary);color:var(--primaryForeground)}
.head{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px 16px}
select{font:500 15px/20px Geist,system-ui,sans-serif;min-height:44px;max-width:100%;padding:0 12px;border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--foreground)}
main{transition:opacity .15s}main[aria-busy=true]{opacity:.55}@media(prefers-reduced-motion:reduce){main{transition:none}}
.activity{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:18px}
/* charts */
.plot{position:relative;height:220px;margin:24px 0 32px 44px;touch-action:pan-y}.plot.tall{height:300px}
.tick{position:absolute;left:0;right:0;border-top:1px solid var(--line);pointer-events:none}.tick span{position:absolute;right:calc(100% + 10px);top:-10px;font-size:13px;line-height:20px;color:var(--mutedForeground)}
.plot svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.slot{position:absolute;top:0;bottom:0}
.slot .bar{position:absolute;bottom:0;left:50%;width:min(24px,100% - 2px);transform:translateX(-50%);border-radius:4px 4px 0 0;background:var(--bar)}
.slot .dot{position:absolute;left:50%;width:10px;height:10px;margin:0 0 -5px -5px;border-radius:50%;background:var(--bar);box-shadow:0 0 0 2px var(--card)}
.dense .slot:not(.on) .dot{width:6px;height:6px;margin:0 0 -3px -3px;box-shadow:none}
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
@media(max-width:860px){.top,.cells{grid-template-columns:1fr}.plot.tall{height:220px}}
@media(max-width:600px){.wrap{padding:24px 16px 48px}.panel:not(.totals,.measures){padding:20px}.activity{grid-template-columns:1fr}.hero{font-size:80px;line-height:80px}h1{font-size:30px;line-height:36px}.seg{flex:1}.seg button{flex:auto;padding:0 8px}}
</style></head><body><div class=wrap>
<header><svg viewBox="0 0 100 100" fill=currentColor aria-hidden=true><path d="${BODY}"/><path d="${FIN}"/><ellipse cx=${HEAD.cx} cy=${HEAD.cy} rx=${HEAD.rx} ry=${HEAD.ry} transform="rotate(${HEAD.rot} ${HEAD.cx} ${HEAD.cy})"/><circle cx=${EYE[0]} cy=${EYE[1]} r=2 fill="var(--background)"/></svg>
<div><h1>zen usage</h1><p class=mist>How zen’s plans hold up on real phones</p></div></header>
<div class=bar-row><div class=seg id=range role=group aria-label="Time range">${[...RANGES, "all"].map((d) => `<button type=button data-days=${d}>${d === "all" ? "All time" : d === 84 ? "12 weeks" : `${d} days`}</button>`).join("")}</div></div>
<main id=main aria-busy=true><div class="panel sk" role=status aria-label=Loading></div></main></div>
<div id=tip hidden></div>
<script>
const $=id=>document.getElementById(id);
const fmt=(n,d)=>Number(n).toFixed(d);
const many=(n,one)=>n+' '+one+(n===1?'':'s');
const date=d=>new Date(d*864e5).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const words=s=>{s=s.replace(/_/g,' ').toLowerCase();return s[0].toUpperCase()+s.slice(1)};
// key, name, note, and which way is better: 1 up, -1 down, 0 neither
const MEASURES=[
 ['late_pct','Finished late','Planned to end after its deadline. Lower is better.',-1],
 ['urgent_late_pct','Late, due within 3 days','Work that arrived with 3 days or less to go. Lower is better.',-1],
 ['soon_late_pct','Late, due within 3 hours','Work that arrived with 3 hours or less to go. Lower is better.',-1],
 ['last_day_pct','Left to the last day','Ends in its last 24 hours, though it had over 3 days. Lower is better.',-1],
 ['night_pct','At night','Planned outside 07:00 to 23:00. Lower is better.',-1],
 ['pace_pct','Time gone before starting','How long work waits before it starts. 0% starts as soon as it arrives, 100% at the deadline.',0],
 ['completion_pct','Marked done','Past plans that got done. Higher is better.',1],
 ['moves_per_event','Other tasks moved','How many other tasks zen moves each time someone makes a change. Lower is better.',-1]];
const EVENTS=[['kept','Kept in place'],['moved','Moved by hand'],['system_move','Moved by zen'],['edited','Edited'],['done','Marked done'],['deleted','Deleted']];
const CHARTS=[['kept_pct','Kept'],...MEASURES,['created','Tasks created'],['done','Tasks marked done'],['active','Phones active']];
const isPct=k=>k.endsWith('_pct'),isCount=k=>['created','done','active'].includes(k);
const value=(k,v)=>isPct(k)?fmt(v,1)+'%':isCount(k)?v.toLocaleString('en'):fmt(v,2);
// how a number moved from the same span just before; the words carry it, the colour repeats it
function change(k,v,was,good){
 if(v==null||was==null)return '';
 const d=v-was,size=fmt(Math.abs(d),isPct(k)?1:isCount(k)?0:2);
 if(!Number(size))return 'No change';
 return '<span class="'+(good?(d*good>0?'up':'down'):'')+'">'+(d>0?'Up ':'Down ')+size+(isPct(k)?' points':'')+'</span>'}
const niceTop=(max,floor)=>{max=Math.max(floor,max);const p=10**Math.floor(Math.log10(max/4)),step=[1,2,5,10].map(m=>m*p).find(s=>s*4>=max);return [step*Math.ceil(max/step-1e-9),step]};
const at=(i,n)=>(i+.5)*100/n;
// a gap stays a gap
const linePath=ys=>ys.map((y,i)=>y==null?'':(ys[i-1]==null?'M':'L')+at(i,ys.length)+' '+y).join('');
// a point with a gap on both sides has no line, so a round cap draws it as a dot
const lonePath=ys=>ys.map((y,i)=>y!=null&&ys[i-1]==null&&ys[i+1]==null?'M'+at(i,ys.length)+' '+y+'h0':'').join('');
const stroke=(d,w)=>'<path d="'+d+'" fill=none stroke="var(--bar)" stroke-width='+(w||2)+' stroke-linejoin=round stroke-linecap=round vector-effect=non-scaling-stroke />';
function cell([k,name,note,good],m){
 const x=m.summary[k],hi=isPct(k)?100:Math.max(1,...m.trend.map(t=>t[k]||0)),ys=m.trend.map(t=>t[k]==null?null:100-100*t[k]/hi),moved=m.previous?change(k,x.mean,m.previous[k],good):'';
 return '<li class=cell><h3>'+name+'</h3>'+(x.n?'<strong>'+value(k,x.mean)+'</strong>':'<span></span>')+'<p style="grid-column:1/-1">'+note+'</p>'
 +(x.n?'<div class=spark><svg viewBox="0 0 100 100" preserveAspectRatio=none aria-hidden=true>'+stroke(linePath(ys))+stroke(lonePath(ys),6)+'</svg></div><div class="facts head"><span>'+many(x.n,'phone')+'</span>'+moved+'</div>':'')+'</li>'}
const ticks=(hi,step,u)=>Array.from({length:Math.round(hi/step)+1},(_,i)=>'<div class=tick style="bottom:'+100*i*step/hi+'%"><span>'+ +(i*step).toFixed(2)+u+'</span></div>').join('');
// slots: {label, v: value text, l: tooltip line, body: mark}; the nearest slot answers the pointer and the arrow keys
const plot=(cls,name,axis,slots,every,over)=>'<div class="plot '+cls+'" tabindex=0 role=group aria-label="'+name+'. Use the arrow keys to read values.">'+axis+(over||'')
 +slots.map((s,i)=>'<div class=slot style="left:'+100*i/slots.length+'%;width:'+100/slots.length+'%"'+(s.v?' data-v="'+s.v+'" data-l="'+s.l+'"':'')+'>'+(s.body||'')+((slots.length-1-i)%every?'':'<span class=x>'+s.label+'</span>')+'</div>').join('')+'</div>';
const table=(head,rows)=>'<details><summary>Show as a table</summary><div class=scroll tabindex=0><table><tr>'+head.map(h=>'<th scope=col>'+h+'</th>').join('')+'</tr>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</table></div></details>';
function chart(k,m){
 const name=CHARTS.find(c=>c[0]===k)[1],pct=isPct(k),count=isCount(k),vals=m.trend.map(t=>t[k]);
 const [hi,step]=pct?[100,25]:niceTop(Math.max(0,...vals.map(v=>v||0)),count?4:1);
 const span=t=>m.step===1?date(t.day):date(t.day)+' to '+date(t.day+m.step-1);
 const ys=vals.map(v=>v==null?null:100-100*v/hi),any=vals.some(v=>v!=null);
 const path=linePath(ys),area=path.split('M').slice(1).filter(r=>r.includes('L')).map(r=>{const p=r.split('L');return 'M'+p[0].split(' ')[0]+' 100L'+p.join('L')+'L'+p[p.length-1].split(' ')[0]+' 100Z'}).join('');
 const over=!any?'<div class=empty><span>Nothing to show for this time range yet</span></div>':count?'':'<svg viewBox="0 0 100 100" preserveAspectRatio=none aria-hidden=true><path d="'+area+'" fill="var(--bar)" opacity=.12 />'+stroke(path)+'</svg>';
 const slots=m.trend.map((t,i)=>({label:date(t.day),v:vals[i]==null?'':value(k,vals[i]),l:name+', '+span(t),
  body:vals[i]==null?'':count?(vals[i]?'<div class=bar style="height:'+100*vals[i]/hi+'%"></div>':''):'<div class=dot style="bottom:'+100*vals[i]/hi+'%"></div>'}));
 return plot('tall'+(count?' bars':'')+(slots.length>15?' dense':''),name+' over time',ticks(hi,step,pct?'%':''),slots,Math.ceil(slots.length/(innerWidth<680?4:8)),over)
  +table([m.step===1?'Day':'Week',name],m.trend.map((t,i)=>[span(t),vals[i]==null?'No data':value(k,vals[i])]).reverse())}
const hbars=items=>{const hi=Math.max(1,...items.map(i=>i[1]));return '<ul class=hb>'+items.map(([l,n])=>'<li'+(n?'':' class=zero')+'><div><span>'+l+'</span><span class=num>'+n+'</span></div><i style="width:'+100*n/hi+'%"></i></li>').join('')+'</ul>'};
let data,picked='kept_pct';
const drawChart=()=>{$('chart').innerHTML=chart(picked,data)};
function render(m){
 data=m;
 const k=m.summary.kept_pct,was=m.previous,ready=MEASURES.filter(r=>m.summary[r[0]].n),waiting=MEASURES.filter(r=>!m.summary[r[0]].n);
 const moved=was?change('kept_pct',k.mean,was.kept_pct,1):'',before='the '+(days==='84'?'12 weeks':days+' days')+' before';
 const totals=[['active',m.active===1?'phone active':'phones active'],['created',m.created===1?'task created':'tasks created'],['done',m.done===1?'task marked done':'tasks marked done']];
 $('main').innerHTML='<div class=top><div><section class=panel><h3>Kept</h3>'
  +(k.n?'<p class=hero>'+fmt(k.mean,1)+'<small>%</small></p><p>of the times zen picked were left alone. Higher is better.</p><p class=mist style="margin-top:6px">'+many(k.n,'phone')+(was?'. '+(moved?moved+' from '+before:'Nothing to compare in '+before):'')+'</p>'
   :'<p class=wait>No plans to count yet</p><p class=mist>This is the share of zen’s picked times that people leave alone. A number shows when someone keeps or moves one in this time range.</p>')
  +'</section><dl class="panel totals">'+totals.map(([key,l])=>'<div><dt>'+l+(was?'<span>'+change(key,m[key],was[key],1)+'</span>':'')+'</dt><dd>'+m[key].toLocaleString('en')+'</dd></div>').join('')
  +'<div><dt>'+(m.installs===1?'phone':'phones')+' in total</dt><dd>'+m.installs.toLocaleString('en')+'</dd></div></dl></div>'
  +'<section class=panel><div class=head><h3>Over time</h3><select id=metric aria-label="Number to chart">'+CHARTS.map(c=>'<option value='+c[0]+(c[0]===picked?' selected':'')+'>'+c[1]+'</option>').join('')+'</select></div><div id=chart></div></section></div>'
  +'<h2>Where the work lands</h2><p class="mist intro">Each number is the average across phones. Work counts once its planned time has passed.'+(was?' Changes are from '+before+'.':'')+'</p><section class="panel measures">'
  +(ready.length?'<ul class=cells>'+ready.map(r=>cell(r,m)).join('')+'</ul>':'')
  +(waiting.length?'<details class=waiting><summary>'+many(waiting.length,'number')+' waiting for data</summary><ul class=cells>'+waiting.map(r=>cell(r,m)).join('')+'</ul></details>':'')+'</section>'
  +'<h2>Activity</h2><div class=activity>'
  +'<section class=panel><h3>Tasks by kind</h3>'+(m.kinds.length?hbars(m.kinds.map(x=>[words(x.kind),x.created]).sort((a,b)=>b[1]-a[1])):'<p class=mist style="margin-top:12px">No tasks in this time range</p>')+'</section>'
  +'<section class=panel><h3>What happened next</h3>'+hbars(EVENTS.map(([e,l])=>[l,m.events[e]]))+'</section></div>';
 drawChart();
 $('metric').onchange=e=>{picked=e.target.value;drawChart()}}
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
const ranges=[...document.querySelectorAll('#range button')];
// the range lives in the address, so a reload or a shared link keeps it
let days=new URLSearchParams(location.search).get('days'),asked=0;
if(!ranges.some(b=>b.dataset.days===days))days='30';
function load(){
 const mine=++asked; // a slow answer for a range already left is dropped
 ranges.forEach(b=>b.setAttribute('aria-pressed',b.dataset.days===days));
 $('main').setAttribute('aria-busy','true');show();
 fetch('/metrics?days='+days).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(m=>{if(mine===asked)render(m)})
 .catch(()=>{if(mine===asked)$('main').innerHTML='<section class=panel><h3>The numbers did not load</h3><p class=mist style="margin-top:4px">Check your connection, then try again.</p><button onclick=load()>Try again</button></section>'})
 .finally(()=>{if(mine===asked)$('main').setAttribute('aria-busy','false')})}
$('range').onclick=e=>{const b=e.target.closest('button');if(!b)return;days=b.dataset.days;history.replaceState(null,'','?days='+days);load()};
load();
</script></body></html>`;
