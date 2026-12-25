// One static page over /metrics: how zen's plans hold up on real phones. The app's look: paper, ink and mint, glass panels, Geist.
// Colours are the app's own tokens, so the page follows a theme change on its next deploy. `bar` marks data; one series per chart, so no legend.
import { BODY, EYE, FIN, HEAD } from "../../src/components/brand/koi-paths";
import { PATHS } from "../../src/components/palette/icon-paths";
import { UI } from "../../src/core/palette";
import { RANGES } from "./metrics";

const vars = (scheme: "light" | "dark") => Object.entries(UI[scheme]).map(([k, v]) => `--${k}:${v}`).join(";");

// The app's icons, plus the few it has no use for, in the same stroke. Two carry a shape the app draws apart from its path.
const ICONS = {
  pin: `${PATHS.pin}M14.5 9a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0`, clock: `${PATHS.clock}M20 13a8 8 0 1 1-16 0 8 8 0 0 1 16 0`,
  flame: PATHS.flame, bolt: PATHS.bolt, calendarX: PATHS.calendarX, moon: PATHS.moon, hourglass: PATHS.hourglass, check: PATHS.check, swap: PATHS.swap,
  plus: PATHS.plus, done: PATHS.done, wand: PATHS.wand, pencil: PATHS.pencil, trash: PATHS.trash, book: PATHS.book, grad: PATHS.grad,
  up: PATHS.up, down: PATHS.down, minus: PATHS.minus, list: PATHS.list, cloudOff: PATHS.cloudOff,
  phone: "M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2",
  work: "M4 7h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M2 13h20",
  people: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  person: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0",
};

export const page = () => `<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1">
<title>zen usage</title>
<link rel=preconnect href="https://fonts.gstatic.com" crossorigin>
<link rel=stylesheet href="https://fonts.googleapis.com/css2?family=Geist:wght@500;600&display=swap">
<style>
:root{color-scheme:light dark;--ease:cubic-bezier(.16,1,.3,1);${vars("light")};--shadow:0 1px 2px rgb(28 27 25/.05),0 10px 28px -12px rgb(28 27 25/.13)}
@media(prefers-color-scheme:dark){:root{${vars("dark")};--shadow:none}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;color:var(--foreground);font:500 15px/21px Geist,system-ui,sans-serif;font-variant-numeric:tabular-nums;
 background:radial-gradient(circle at 0 0,var(--glow1),transparent 620px),radial-gradient(circle at 100% 50%,var(--glow2),transparent 520px),var(--background)}
::selection{background:var(--mint);color:var(--mintForeground)}
:focus-visible{outline:2px solid var(--ring);outline-offset:4px;border-radius:8px}
.wrap{max-width:1240px;margin:0 auto;padding:40px 32px 72px}
h1,h2,h3,p,ul,dl,dd{margin:0;padding:0}ul{list-style:none}
h1{font-size:34px;line-height:40px;font-weight:600;letter-spacing:-.02em}
h2{font-size:24px;line-height:30px;font-weight:600;letter-spacing:-.01em}
.mist{color:var(--mutedForeground)}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.ico{width:1.25em;height:1.25em;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
header{display:flex;flex-wrap:wrap;gap:16px;align-items:center;margin:0 4px 24px}header>svg{width:56px;height:56px;flex:none}header .seg{margin-left:auto}
.panel{background:var(--glass);border:1px solid var(--glassEdge);border-radius:28px;box-shadow:var(--shadow);padding:24px;min-width:0}
/* what a colour means: green is wanted, terracotta is not. The chart, ring and blocks all read --bar */
.dial,.hb i{--track:color-mix(in srgb,var(--bar) 20%,transparent)}
.bad{--bar:var(--destructive);--fill:var(--kindExam);--fillInk:var(--kindExamInk)}.good{--fill:var(--kindStudy);--fillInk:var(--kindStudyInk)}.even{--bar:var(--mutedForeground);--fill:var(--kindTask);--fillInk:var(--kindTaskInk)}
.focus{display:grid;grid-template-columns:300px 1fr;gap:24px 40px;padding:28px 28px 12px}
.name{display:flex;align-items:center;gap:10px}
.hero{display:flex;align-items:baseline;flex-wrap:wrap;gap:0 14px;font-size:84px;line-height:88px;font-weight:600;letter-spacing:-.04em;margin:16px 0 18px}.hero small{font-size:.5em;letter-spacing:0;margin-left:-10px}
.move{display:inline-flex;align-items:center;gap:3px;font-size:15px;line-height:20px;font-weight:600;letter-spacing:0;color:var(--mutedForeground)}.move.up{color:var(--success)}.move.down{color:var(--destructive)}
/* ten blocks, filled to the percentage */
.blocks{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin-bottom:18px;max-width:300px}
.blocks i{position:relative;display:grid;place-items:center;aspect-ratio:1;border-radius:14px;overflow:hidden;background:var(--btn);color:var(--mutedForeground);font-size:19px}
.blocks i b{position:absolute;inset:0;display:grid;place-items:center;background:var(--fill);color:var(--fillInk);clip-path:inset(0 calc(100% - var(--full)) 0 0)}
.about{text-wrap:pretty;max-width:34ch}.how{margin-top:8px;font-size:13px;line-height:19px}
.tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;padding:8px;margin:16px 0}
.tile{display:grid;grid-template-columns:auto 1fr;align-items:center;gap:0 14px;min-height:84px;margin:0;padding:12px 14px;border-radius:20px;background:none;color:var(--foreground);text-align:left;font-weight:500;font-size:15px;line-height:20px}
.tile:hover{opacity:1;background:var(--btn)}.tile[aria-pressed=true]{background:var(--btn);box-shadow:inset 0 0 0 2px var(--foreground)}
.tile strong{display:flex;align-items:center;gap:8px;font-size:22px;line-height:28px;font-weight:600;letter-spacing:-.01em}.tile .label{color:var(--mutedForeground)}
.dial{position:relative;display:grid;place-items:center;width:52px;height:52px;border-radius:50%;font-size:17px;color:var(--fillInk);background:radial-gradient(circle,var(--fill) 0 19px,transparent 19.5px)}
.dial .ring{position:absolute;inset:0;transform:rotate(-90deg);fill:none;stroke-width:3.5;stroke-linecap:round}
.seg{display:flex;padding:4px;border-radius:99px;background:var(--btn)}.seg button{font-size:15px;line-height:20px;font-weight:500;min-height:44px;margin:0;padding:0 18px;background:none;color:var(--mutedForeground);white-space:nowrap}
.seg button[aria-pressed=true]{background:var(--primary);color:var(--primaryForeground)}
main[aria-busy=true]{opacity:.55}
/* everything grows from nothing to its value, once per load or pick; the resting style is the final one */
@media(prefers-reduced-motion:no-preference){
main{transition:opacity .15s}.seg button,.tile{transition:background .2s,color .2s,box-shadow .2s}
.plot{animation:wipe .7s var(--ease)}.ring circle+circle{animation:sweep .8s var(--ease)}.hb i b{transform-origin:0 50%;animation:grow .7s var(--ease)}.slot .bar{transform-origin:50% 100%;animation:rise .5s var(--ease) backwards;animation-delay:calc(var(--i)*12ms)}
.blocks i b{animation:fill .35s var(--ease) backwards;animation-delay:calc(var(--i)*45ms)}
@keyframes wipe{from{clip-path:inset(-20px 100% -40px -60px)}to{clip-path:inset(-20px -20px -40px -60px)}}
@keyframes sweep{from{stroke-dasharray:0 100}}
@keyframes grow{from{transform:scaleX(0)}}
@keyframes rise{from{transform:translateX(-50%) scaleY(0)}}
@keyframes fill{from{clip-path:inset(0 100% 0 0)}}}
.activity{display:grid;grid-template-columns:1fr 1fr;gap:16px}
/* charts */
.plot{position:relative;height:350px;margin:10px 0 32px 44px;touch-action:pan-y}
.graph{position:relative;min-width:0}
.tick{position:absolute;left:0;right:0;border-top:1px solid var(--line);pointer-events:none}.tick span{position:absolute;right:calc(100% + 10px);top:-10px;font-size:13px;line-height:20px;color:var(--mutedForeground)}
.plot>svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.slot{position:absolute;top:0;bottom:0}
.slot .bar{position:absolute;bottom:0;left:50%;width:min(24px,100% - 2px);transform:translateX(-50%);border-radius:4px 4px 0 0;background:var(--bar)}
.slot .dot{position:absolute;left:50%;width:10px;height:10px;margin:0 0 -5px -5px;border-radius:50%;background:var(--bar);box-shadow:0 0 0 2px var(--card)}
.dense .slot:not(.on) .dot{width:6px;height:6px;margin:0 0 -3px -3px;box-shadow:none}
.slot.on{background:linear-gradient(var(--mutedForeground),var(--mutedForeground)) center/1px 100% no-repeat}.bars .slot.on{background:var(--btn)}
.slot .x{position:absolute;top:calc(100% + 8px);left:50%;transform:translateX(-50%);font-size:13px;line-height:20px;color:var(--mutedForeground);white-space:nowrap}
.slot:last-child .x{left:auto;right:0;transform:none}
.empty{position:absolute;inset:0;display:grid;place-items:center;font-size:44px;color:var(--mutedForeground);opacity:.5}
.hb{display:grid;gap:14px;margin-top:20px}.hb li{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:0 14px}.hb .dial{width:38px;height:38px;grid-row:span 2}.hb .num{font-weight:600}
.hb i{grid-column:2/-1;height:8px;margin-top:4px;border-radius:4px;overflow:hidden;background:var(--track)}.hb i b{display:block;height:100%;border-radius:4px;background:var(--bar)}.hb .zero{color:var(--mutedForeground)}
summary{display:grid;place-items:center;width:44px;height:44px;margin-left:auto;border-radius:50%;color:var(--mutedForeground);cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}summary:hover,[open]>summary{background:var(--btn);color:var(--foreground)}
.scroll{max-height:340px;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--mutedForeground) transparent}
table{width:100%;border-collapse:collapse;margin-top:8px}td,th{padding:10px 4px;text-align:left;font-weight:500;border-bottom:1px solid var(--line)}tr:last-child td{border-bottom:0}th{font-size:13px;font-weight:500;color:var(--mutedForeground)}td+td,th+th{text-align:right}
#tip{position:fixed;z-index:1;pointer-events:none;background:var(--primary);color:var(--primaryForeground);border-radius:14px;padding:8px 14px;white-space:nowrap}#tip b{display:block;font-weight:600}
button{font:600 17px/24px Geist,system-ui,sans-serif;min-height:48px;padding:0 24px;margin-top:20px;border:0;border-radius:99px;background:var(--primary);color:var(--primaryForeground);cursor:pointer}button:hover{opacity:.88}button:active{transform:scale(.97)}
.sk{height:460px}.fail{display:grid;justify-items:start;gap:4px}.fail>.ico{font-size:32px;margin-bottom:8px}
@media(max-width:1060px){.tiles{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:860px){.focus{grid-template-columns:1fr}.plot{height:220px}.blocks{grid-template-columns:repeat(10,1fr);gap:5px;max-width:none}.blocks i{border-radius:9px;font-size:14px}}
@media(max-width:760px){.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:600px){.wrap{padding:24px 16px 48px}.focus{padding:20px 20px 8px}.activity{grid-template-columns:1fr}h1{font-size:30px;line-height:36px}header .seg{flex:1 0 100%;margin:0}.seg button{flex:auto;padding:0 8px}.tiles{gap:4px;padding:6px}.tile{gap:0 8px;padding:10px 6px}.tile .dial{width:44px;height:44px;font-size:15px;background:radial-gradient(circle,var(--fill) 0 16px,transparent 16.5px)}.tile strong{gap:0 5px;flex-wrap:wrap;font-size:19px;line-height:24px}.tile .move{gap:1px;font-size:14px}}
</style></head><body><div class=wrap>
<header><svg viewBox="0 0 100 100" fill=currentColor aria-hidden=true><path d="${BODY}"/><path d="${FIN}"/><ellipse cx=${HEAD.cx} cy=${HEAD.cy} rx=${HEAD.rx} ry=${HEAD.ry} transform="rotate(${HEAD.rot} ${HEAD.cx} ${HEAD.cy})"/><circle cx=${EYE[0]} cy=${EYE[1]} r=2 fill="var(--background)"/></svg>
<h1>zen usage</h1>
<div class=seg id=range role=group aria-label="Time range">${[...RANGES, "all"].map((d) => `<button type=button data-days=${d}>${d === "all" ? "All time" : d === 84 ? "12 weeks" : `${d} days`}</button>`).join("")}</div></header>
<main id=main aria-busy=true><div class="panel sk" role=status aria-label=Loading></div></main></div>
<div id=tip hidden></div><p id=said class=sr role=status></p>
<script>
const ICONS=${JSON.stringify(ICONS)};
const ico=n=>'<svg class=ico viewBox="0 0 24 24" aria-hidden=true><path d="'+ICONS[n]+'"/></svg>';
const $=id=>document.getElementById(id);
const fmt=(n,d)=>Number(n).toFixed(d);
const date=d=>new Date(d*864e5).toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
// key, icon, label, what it counts (shown for the picked one), and which way is better: 1 up, -1 down, 0 neither
const NUMBERS=[
 ['kept_pct','pin','Kept','Times zen picked that people left alone',1],
 ['completion_pct','check','Finished','Past plans that got done',1],
 ['late_pct','clock','Late','Planned to end after the deadline',-1],
 ['last_day_pct','calendarX','Last day','Ends in the last 24 hours, though it had over 3 days',-1],
 ['urgent_late_pct','flame','Late, 3 days','Late, for work that came with 3 days or less to go',-1],
 ['soon_late_pct','bolt','Late, 3 hours','Late, for work that came with 3 hours or less to go',-1],
 ['night_pct','moon','At night','Planned outside 07:00 to 23:00',-1],
 ['pace_pct','hourglass','Wait','How much of the time to the deadline goes by before work starts',0],
 ['moves_per_event','swap','Shuffled','Other tasks zen moves each time someone makes a change',-1],
 ['created','plus','New tasks','Tasks people added',1],
 ['done','done','Ticked off','Tasks people marked done',1],
 ['active','phone','Phones','Phones that used zen',1]];
const EVENTS=[['kept','pin','Kept','good'],['moved','swap','Moved by hand','bad'],['system_move','wand','Moved by zen','even'],['edited','pencil','Edited','even'],['done','done','Ticked off','good'],['deleted','trash','Deleted','bad']];
const KINDS={STUDY:['book','Study','Study'],EXAM_PREP:['grad','Exam prep','Exam'],WORK:['work','Work','Asg'],SOCIAL:['people','Social','Hol'],PERSONAL:['person','Personal','Task']};
const isPct=k=>k.endsWith('_pct'),isCount=k=>['created','done','active'].includes(k);
const value=(k,v)=>isPct(k)?fmt(v,1)+'%':isCount(k)?v.toLocaleString('en'):fmt(v,2);
const side=good=>good>0?'good':good<0?'bad':'even';
// how a number moved from the same span just before: an arrow and a size, in words for a screen reader
function change(k,v,was,good){
 if(v==null||was==null)return '';
 const d=v-was,size=fmt(Math.abs(d),isPct(k)?1:isCount(k)?0:2);
 if(!Number(size))return '<span class=move>'+ico('minus')+'<span class=sr>No change</span></span>';
 const better=d*good>0;
 return '<span class="move '+(good?(better?'up':'down'):'')+'">'+ico(d>0?'up':'down')+'<span class=sr>'+(d>0?'Up ':'Down ')+'</span>'+size+(good?'<span class=sr>, '+(better?'better':'worse')+'</span>':'')+'</span>'}
const niceTop=(max,floor)=>{max=Math.max(floor,max);const p=10**Math.floor(Math.log10(max/4)),step=[1,2,5,10].map(m=>m*p).find(s=>s*4>=max);return [step*Math.ceil(max/step-1e-9),step]};
const at=(i,n)=>(i+.5)*100/n;
// a gap stays a gap
const linePath=ys=>ys.map((y,i)=>y==null?'':(ys[i-1]==null?'M':'L')+at(i,ys.length)+' '+y).join('');
const stroke=d=>'<path d="'+d+'" fill=none stroke="var(--bar)" stroke-width=2 stroke-linejoin=round stroke-linecap=round vector-effect=non-scaling-stroke />';
// the icon on its tint; a percentage also draws as the ring around it
const dial=(icon,v)=>'<span class=dial>'+(v==null?'':'<svg class=ring viewBox="0 0 52 52" aria-hidden=true><circle cx=26 cy=26 r=24 stroke="var(--track)"/>'+(v>0?'<circle cx=26 cy=26 r=24 stroke="var(--bar)" pathLength=100 stroke-dasharray="'+Math.min(v,99.9)+' 100"/>':'')+'</svg>')+ico(icon)+'</span>';
const valueOf=(k,m)=>isCount(k)?m[k]:m.summary[k].n?m.summary[k].mean:null;
const moveOf=(k,m,good)=>m.previous?change(k,valueOf(k,m),m.previous[k],good):'';
function tile([k,icon,label,,good],m){
 const v=valueOf(k,m);
 return '<button type=button class="tile '+side(good)+'" data-k='+k+' aria-pressed='+(k===picked)+'>'+dial(icon,isPct(k)?v||0:null)
 +'<span><strong>'+(v==null?'<span class=mist aria-hidden=true>–</span><span class=sr>No data</span>':isPct(k)?fmt(v,0)+'%':value(k,v))+moveOf(k,m,good)+'</strong><span class=label>'+label+'</span></span></button>'}
const blocks=(icon,v)=>'<div class=blocks aria-hidden=true>'+Array.from({length:10},(_,i)=>'<i>'+ico(icon)+'<b style="--i:'+i+';--full:'+Math.max(0,Math.min(100,v*10-i*100))+'%">'+ico(icon)+'</b></i>').join('')+'</div>';
const ticks=(hi,step,u)=>Array.from({length:Math.round(hi/step)+1},(_,i)=>'<div class=tick style="bottom:'+100*i*step/hi+'%"><span>'+ +(i*step).toFixed(2)+u+'</span></div>').join('');
// slots: {label, v: value text, l: tooltip line, body: mark}; the nearest slot answers the pointer and the arrow keys
const plot=(cls,name,axis,slots,every,over)=>'<div class="plot '+cls+'" tabindex=0 role=group aria-label="'+name+'. Use the arrow keys to read values.">'+axis+(over||'')
 +slots.map((s,i)=>'<div class=slot style="left:'+100*i/slots.length+'%;width:'+100/slots.length+'%"'+(s.v?' data-v="'+s.v+'" data-l="'+s.l+'"':'')+'>'+(s.body||'')+((slots.length-1-i)%every?'':'<span class=x>'+s.label+'</span>')+'</div>').join('')+'</div>';
const table=(head,rows)=>'<details><summary title="Show as a table" aria-label="Show as a table">'+ico('list')+'</summary><div class=scroll tabindex=0><table><tr>'+head.map(h=>'<th scope=col>'+h+'</th>').join('')+'</tr>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</table></div></details>';
function chart(k,m){
 const name=NUMBERS.find(c=>c[0]===k)[2],pct=isPct(k),count=isCount(k),vals=m.trend.map(t=>t[k]);
 const [hi,step]=pct?[100,25]:niceTop(Math.max(0,...vals.map(v=>v||0)),count?4:1);
 const span=t=>m.step===1?date(t.day):date(t.day)+' to '+date(t.day+m.step-1);
 const ys=vals.map(v=>v==null?null:100-100*v/hi),any=vals.some(v=>v!=null);
 const path=linePath(ys),area=path.split('M').slice(1).filter(r=>r.includes('L')).map(r=>{const p=r.split('L');return 'M'+p[0].split(' ')[0]+' 100L'+p.join('L')+'L'+p[p.length-1].split(' ')[0]+' 100Z'}).join('');
 const over=!any?'<div class=empty>'+ico(NUMBERS.find(c=>c[0]===k)[1])+'<span class=sr>No data for this time range</span></div>':count?'':'<svg viewBox="0 0 100 100" preserveAspectRatio=none aria-hidden=true><path d="'+area+'" fill="var(--bar)" opacity=.12 />'+stroke(path)+'</svg>';
 const slots=m.trend.map((t,i)=>({label:date(t.day),v:vals[i]==null?'':value(k,vals[i]),l:span(t),
  body:vals[i]==null?'':count?(vals[i]?'<div class=bar style="--i:'+i+';height:'+100*vals[i]/hi+'%"></div>':''):'<div class=dot style="bottom:'+100*vals[i]/hi+'%"></div>'}));
 return plot((count?'bars':'')+(slots.length>15?' dense':''),name+' over time',ticks(hi,step,pct?'%':''),slots,Math.ceil(slots.length/(innerWidth<680?3:8)),over)
  +table([m.step===1?'Day':'Week',name],m.trend.map((t,i)=>[span(t),vals[i]==null?'<span class=mist>No data</span>':value(k,vals[i])]).reverse())}
// the track is all of them together, so each bar is a share of the whole
const hbars=rows=>{const all=Math.max(1,rows.reduce((t,r)=>t+r.n,0));return '<ul class=hb>'+rows.map(r=>'<li class="'+(r.side||'')+(r.n?'':' zero')+'"'+(r.hue?' style="--fill:var(--kind'+r.hue+');--fillInk:var(--kind'+r.hue+'Ink);--bar:var(--kind'+r.hue+'Ink)"':'')+'>'+dial(r.icon)+'<span>'+r.label+'</span><span class=num>'+r.n+'</span><i><b style="width:'+100*r.n/all+'%"></b></i></li>').join('')+'</ul>'};
// the final text is already there, so a page that never paints a frame still shows the right number
function countUp(el,to,text){
 if(matchMedia('(prefers-reduced-motion:reduce)').matches)return;
 const t0=performance.now(),frame=t=>{const p=Math.min(1,Math.max(0,(t-t0)/600));el.textContent=text(p<1?to*(1-(1-p)**4):to);if(p<1&&el.isConnected)requestAnimationFrame(frame)};
 requestAnimationFrame(frame)}
let data,picked='kept_pct';
// a share is each phone's own, then averaged: say so, or the headline and the chart's points seem not to agree
const how=(k,m)=>{const n=!isCount(k)&&m.summary[k].n;return n?'<p class="mist about how">Each phone counted once: its own figure over the whole range, averaged over '+n+(n===1?' phone':' phones')+'. Each point on the chart does the same for one '+(m.step===1?'day':'week')+'.</p>':''};
// the picked number, large, with its chart
function focus(){
 const [k,icon,label,about,good]=NUMBERS.find(n=>n[0]===picked),v=valueOf(k,data),text=v==null?'':value(k,v);
 $('focus').className='panel focus '+side(good);
 $('focus').innerHTML='<div><h2 class=name>'+ico(icon)+label+'</h2><p class=hero>'+(v==null?'<span class=mist>–</span><span class=sr>No data</span>':isPct(k)?'<span id=big>'+fmt(v,1)+'</span><small>%</small>':'<span id=big>'+text+'</span>')+moveOf(k,data,good)+'</p>'
  +(isPct(k)?blocks(icon,v||0):'')+'<p class="mist about">'+about+(k==='active'?', of '+data.installs+' in total':'')+'</p>'+how(k,data)+'</div><div class=graph>'+chart(k,data)+'</div>';
 if(v!=null)countUp($('big'),v,x=>isPct(k)?fmt(x,1):value(k,isCount(k)?Math.round(x):x));
 $('said').textContent=label+', '+(text||'no data')}
function render(m){
 data=m;
 const kinds=m.kinds.map(x=>({n:x.created,icon:KINDS[x.kind][0],label:KINDS[x.kind][1],hue:KINDS[x.kind][2]})).sort((a,b)=>b.n-a.n);
 $('main').innerHTML='<section id=focus></section><section class="panel tiles" aria-label="All numbers">'+NUMBERS.map(n=>tile(n,m)).join('')+'</section>'
  +'<div class=activity><section class=panel><h2>What people plan</h2>'+(kinds.length?hbars(kinds):'<p class=mist style="margin-top:12px">No tasks yet</p>')+'</section>'
  +'<section class=panel><h2>What happens next</h2>'+hbars(EVENTS.map(([e,icon,label,s])=>({n:m.events[e],icon,label,side:s})))+'</section></div>';
 focus()}
$('main').addEventListener('click',e=>{
 const t=e.target.closest('.tile');if(!t)return;
 picked=t.dataset.k;document.querySelectorAll('.tile').forEach(b=>b.setAttribute('aria-pressed',b===t));focus();
 // on a phone the chart can be above the screen: bring it back
 if($('focus').getBoundingClientRect().top<0)$('focus').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})});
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
 .catch(()=>{if(mine===asked)$('main').innerHTML='<section class="panel fail" role=alert>'+ico('cloudOff')+'<h2>The numbers did not load</h2><p class=mist>Check your connection, then try again.</p><button onclick=load()>Try again</button></section>'})
 .finally(()=>{if(mine===asked)$('main').setAttribute('aria-busy','false')})}
$('range').onclick=e=>{const b=e.target.closest('button');if(!b)return;days=b.dataset.days;history.replaceState(null,'','?days='+days);load()};
load();
</script></body></html>`;
