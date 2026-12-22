/* Revival Studio: quality plan for the streams
 * Loaded before the app (see index.html). The app calls TRMWO_qplan() once.
 *
 * One row of buttons that sets the picture quality of YouTube and Facebook separately:
 *   YouTube 1080p + Facebook 720p · Both 720p · Both 1080p · My own.
 * A destination can only be sent LOWER than the main picture (it gets a smaller copy made by this computer), so for "YouTube 1080p" to mean
 * anything the main picture must be 1080p too. A plan button sets the main picture to the highest quality in the plan; choosing a destination's
 * quality by hand can raise it, never lower it. Nothing is changed at start-up, and nothing while live or recording. After a change by hand,
 * a ticked destination on "Same as the main quality" keeps the main picture where it is.
 * The steps offered in the drop-downs are written in index.html (they must exist before the saved choices are put back).
 */
window.TRMWO_qplan=function(X){
const {$,store,toast}=X;
const PLANS={
  ytfb:{name:"YouTube 1080p · Facebook 720p",yt:"1080:3000",fb:"720:2000"},
  b720:{name:"Both 720p",yt:"720:2500",fb:"720:2500"},
  b1080:{name:"Both 1080p",yt:"1080:4500",fb:"1080:4500"}};
const SEL={yt:"#dYtQ",fb:"#dFbQ"},RES={1080:"1920x1080",720:"1280x720",480:"854x480"};
const parse=v=>{const [h,k]=String(v||"").split(":");return {h:+h||0,kbps:+k||0};};
const top=L=>L.reduce((a,d)=>!a||d.h>a.h||(d.h===a.h&&d.kbps>a.kbps)?d:a,null);   // the highest picture; at the same height the higher bitrate (a stream can't be sent at more than the main one)
const busy=()=>X.live().state!=="off"||!!X.rec().mr;
let own=false,applying=false;   // own: "My own" was pressed, so it stays lit although the choices still match a plan
function current(){const y=$(SEL.yt).value,f=$(SEL.fb).value;
  if(!own)for(const [id,p] of Object.entries(PLANS))if(p.yt===y&&p.fb===f)return id;return "own";}
function setMain(q){
  const res=q&&RES[q.h];if(!res)return false;
  const r=$("#streamRes"),s=$("#streamQ"),kb=$("#streamKbps");
  if(r.value===res&&X.streamKbps()===q.kbps)return false;
  if(r.value!==res){r.value=res;r.dispatchEvent(new Event("change",{bubbles:true}));}   // fills the bitrate list for this height and resizes the program picture
  if([...s.options].some(o=>+o.value===q.kbps))s.value=String(q.kbps);else{s.value="custom";kb.value=q.kbps;}
  for(const e of [s,kb])e.dispatchEvent(new Event("change",{bubbles:true}));
  return true;}
/* after a change by hand: the main picture is only ever raised to what was asked for. It is never lowered here, because the recording and a
   destination on "Same as the main quality" use it too; the plan buttons (or Quality & backup) are for that */
function follow(){if(busy())return false;const ds=X.destinations().filter(d=>d.id!=="nw");if(!ds.length||ds.some(d=>!d.h))return false;
  const t=top(ds),h=X.resHeight();return t.h>h||(t.h===h&&t.kbps>X.streamKbps())?setMain(t):false;}
function render(){
  if(!$("#qplanRow"))return;
  const cur=current();$("#qplanRow").querySelectorAll("button[data-plan]").forEach(b=>{const on=b.dataset.plan===cur;b.classList.toggle("on",on);b.setAttribute("aria-pressed",String(on));});
  const main=X.resHeight(),all=X.destinations(),ds=all.filter(d=>d.id!=="nw"),notes=[],names=L=>L.map(d=>d.name).join(" and ");
  notes.push(`Main picture: ${main}p (recordings too).`);
  const over=ds.filter(d=>d.h>main),low=ds.filter(d=>d.h&&d.h<main);
  if(over.length)notes.push(`⚠ ${names(over)} ${over.length>1?"are":"is"} set higher than the main picture, so only ${main}p is sent there. Press a plan to put this right.`);
  if(low.length)notes.push(`${names(low)} ${low.length>1?"get":"gets"} a smaller copy made by this computer.`);
  const kb=all.reduce((t,d)=>t+(d.kbps?Math.min(d.kbps,X.streamKbps()):X.streamKbps())+(d.akbps||192),0);
  if(all.length)notes.push(`Upload needed: about ${(kb/1000).toFixed(1)} Mbps (picture and sound).`);
  const held=store.get("lastSent",null);   // what the last stream really sent, all platforms together (not a speed test: the line may carry more)
  if(all.length&&held&&held.k>300){notes.push(`Your last stream (${new Date(held.at).toLocaleDateString([],{day:"numeric",month:"short"})}) sent about ${(held.k/1000).toFixed(1)} Mbps.`);
    if(kb>held.k*.97)notes.push("⚠ This plan asks for as much or more: try it on a test stream before a service.");}
  if(busy())notes.push("The plan can be changed when the stream and the recording are off.");
  const t=notes.join(" "),h=$("#qplanHint");if(h.textContent!==t)h.textContent=t;}
function apply(id){
  if(busy()){toast("End the stream and recording before changing the quality plan.",4000);render();return;}
  const p=PLANS[id];own=!p;
  if(p){applying=true;
    try{for(const k of ["yt","fb"]){const s=$(SEL[k]);s.value=p[k];s.dispatchEvent(new Event("change",{bubbles:true}));}}finally{applying=false;}
    // the main picture: the highest of the ticked destinations (of the plan itself when neither is ticked yet)
    const ds=X.destinations().filter(d=>d.id!=="nw"&&d.h);setMain(top(ds.some(d=>d.id==="yt"||d.id==="fb")?ds:[parse(p.yt),parse(p.fb)]));
    toast("Quality plan: "+p.name,3500);}
  else toast("My own: pick each destination's quality under its Advanced.",4000);
  render();}
$("#qplanRow").addEventListener("click",e=>{const b=e.target.closest("button[data-plan]");if(b)apply(b.dataset.plan);});
for(const id of ["#dYtQ","#dFbQ","#dCuQ"])$(id).addEventListener("change",()=>{if(applying)return;own=false;follow();render();});
for(const id of ["#dYtOn","#dFbOn","#dCuOn","#streamRes","#streamQ","#streamKbps"])$(id).addEventListener("change",render);
setInterval(()=>{try{if(X.streamOpen())render();}catch{}},3000);
/* noted while live, once the figures have settled: how much was really sent to the platforms that were keeping up */
setInterval(()=>{try{const L=X.live();if(L.state!=="live")return;const ds=Object.values(L.ds).filter(d=>d.state==="live");
  if(!ds.length||ds.some(d=>d.health!=="good"||!d.kbps||performance.now()-d.since<60000))return;store.set("lastSent",{k:Math.round(ds.reduce((t,d)=>t+d.kbps,0)),at:Date.now()});}catch{}},10000);
render();
return{apply,follow,current,render,PLANS};
};
