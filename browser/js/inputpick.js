/* Revival Studio: the Add input window
 * Loaded before the app (see index.html). The app calls TRMWO_inputpick() once and hands over what this part borrows from the rest of the app.
 * Plain values are passed as they are; things that change later are passed as small functions (X.name()). */
window.TRMWO_inputpick=function(X){
const store=X.store,BUILTINS=X.BUILTINS;
const $=X.$,setPreview=(...a)=>X.setPreview(...a),toast=(...a)=>X.toast(...a),mkVideo=(...a)=>X.mkVideo(...a),addInput=(...a)=>X.addInput(...a),addVideoList=(...a)=>X.addVideoList(...a),addStreamUrl=(...a)=>X.addStreamUrl(...a),helperHttp=(...a)=>X.helperHttp(...a),addNetInput=(...a)=>X.addNetInput(...a),addPhotos=(...a)=>X.addPhotos(...a),addAudioFile=(...a)=>X.addAudioFile(...a),addAudioInput=(...a)=>X.addAudioInput(...a),fontReady=(...a)=>X.fontReady(...a),addTitle=(...a)=>X.addTitle(...a),openMulti=(...a)=>X.openMulti(...a),addBuiltin=(...a)=>X.addBuiltin(...a);
/* ---------- the Input select window (like vMix) ---------- */
const ACATS=[
  ["video","▶","Video"],["list","☰","List"],["camera","🎥","Camera"],["screen","🖥","Desktop capture"],["stream","📡","Stream (link)"],["netin","📥","Zoom / network"],["phone","📱","Phone (Blackmagic Camera)"],
  ["image","🖼","Image"],["photos","🗂","Photos"],["colour","■","Colour"],["audio","♪","Audio"],["audioin","🎙","Audio input"],
  ["title","T","Title"],["multi","⧉","Picture-in-picture"],["frame","▣","Camera frames"],["builtin","★","Built-in"]];
let aCat=store.get("aCat","video"),aPick=null;
function openAddInput(cat){if(cat)aCat=cat;renderAddCats();renderAddPane();if(!$("#dlgAdd").open)$("#dlgAdd").showModal();}
function renderAddCats(){const nav=$("#aCats");nav.innerHTML="";ACATS.forEach(([k,ic,name])=>{const b=document.createElement("button");b.type="button";b.setAttribute("aria-selected",String(k===aCat));b.innerHTML=`<span class="ai">${ic}</span><span></span>`;b.lastChild.textContent=name;b.onclick=()=>{aCat=k;store.set("aCat",k);renderAddCats();renderAddPane();};nav.appendChild(b);});}
function pickFiles(accept,multi){return new Promise(res=>{const f=$("#aFiles");f.accept=accept;f.multiple=!!multi;f.value="";f.onchange=()=>res([...f.files]);f.click();});}
const added=(inp)=>{if(inp){setPreview(inp.id);toast(`“${inp.name}” added and put on preview.`,2200);}$("#dlgAdd").close();};
function renderAddPane(){
  const P=$("#aPane");P.innerHTML="";const h=(t,hint)=>{P.insertAdjacentHTML("beforeend",`<h3></h3><div class="hint"></div>`);P.children[P.children.length-2].textContent=t;P.lastChild.textContent=hint;};
  const btn=(label,fn,cls="primary")=>{const b=document.createElement("button");b.type="button";b.className="btn "+cls;b.textContent=label;b.onclick=fn;P.appendChild(b);return b;};
  const html=x=>{const d=document.createElement("div");d.innerHTML=x;P.appendChild(d);return d;};
  switch(aCat){
    case "video":h("Video","Play a video file (MP4, WebM, MOV). It repeats by itself; use ❚❚ on the input to pause.");
      html('<label class="check"><input type="checkbox" id="aLoop" checked> Repeat the video</label>');
      btn("Choose video file(s)…",async()=>{const fs=await pickFiles("video/*",true);if(!fs.length)return;let last;for(const f of fs){const url=URL.createObjectURL(f),v=mkVideo();v.src=url;v.loop=$("#aLoop")?.checked!==false;v.play().catch(()=>{});last=addInput({type:"video",name:f.name.replace(/\.[^.]+$/,"").slice(0,28),el:v,url});}added(last);});break;
    case "list":h("List","Several videos played one after another, as one input. Good for announcements or a countdown before service.");
      html('<label class="check"><input type="checkbox" id="aLoop" checked> Start again from the first video at the end</label>');
      btn("Choose the videos (in order)…",async()=>{const fs=await pickFiles("video/*",true);if(!fs.length)return;fs.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));added(addVideoList(fs,$("#aLoop").checked));});
      html('<div class="hint">They play in name order (01 Welcome.mp4, 02 Notices.mp4…).</div>');break;
    case "camera":h("Camera","USB cameras and HDMI capture cards. You can pick several at once, then set resolution, frame rate, picture and audio with ⚙ on each camera.");
      btn("Choose cameras…",()=>{$("#dlgAdd").close();$("#addCam").click();});break;
    case "screen":h("Desktop capture","Show a screen, a window or a browser tab: slides, a website, a Zoom call. Chrome asks which one to share.");
      btn("Choose what to capture…",()=>{$("#dlgAdd").close();$("#addScreen").click();});break;
    case "stream":h("Stream (link)","Play a video from a web link: a direct MP4 or WebM file, or an HLS stream (.m3u8) where the browser supports it. The site must allow other apps to show it.");
      html('<div class="field"><span>Link</span><input class="inp" id="aUrl" placeholder="https://…/video.mp4 or …/live.m3u8"></div><div class="field"><span>Name (optional)</span><input class="inp" id="aUrlName" placeholder="e.g. Online guest"></div>');
      btn("Add stream",()=>{const u=$("#aUrl").value.trim();if(!/^https?:\/\//i.test(u)){toast("Paste a link that starts with http:// or https://");return;}added(addStreamUrl(u,$("#aUrlName").value.trim()));});
      html('<div class="hint">For SRT, RTMP or NDI sources (another vMix or OBS), receive them in OBS or vMix and share that screen with Desktop capture, or send them to this computer as a web stream.</div>');break;
    case "netin":{h("Zoom / network input","Zoom, OBS, vMix or a phone app sends its live stream to TRMWO, and it becomes an input with its sound.");
      const nm=store.get("niMode","key");
      html('<div class="line" style="gap:16px;flex-wrap:wrap"><label class="check"><input type="radio" name="niM" value="key"> Zoom, OBS or a phone sends to this app (port and stream key)</label><label class="check"><input type="radio" name="niM" value="link"> I have a link (paste it)</label></div>').querySelectorAll("input").forEach(r=>{r.checked=r.value===nm;r.onchange=()=>{store.set("niMode",r.value);renderAddPane();};});
      if(nm==="link"){
        html('<div class="field"><span>Link to the live stream or video</span><input class="inp" id="niLink" placeholder="https://…/live.m3u8  or  https://…/video.mp4" spellcheck="false"></div><div class="field"><span>Name (optional)</span><input class="inp" id="niLinkName" placeholder="e.g. Zoom guest"></div>');
        btn("Add from link",()=>{const u=$("#niLink").value.trim();if(!/^https?:\/\//i.test(u)){toast("Paste a link that starts with http:// or https://");return;}added(addStreamUrl(u,$("#niLinkName").value.trim()||"Link input"));});
        html('<div class="hint"><b>What a link can and can\'t do:</b> it works for a direct video or live-stream address (.m3u8 or .mp4), for example the HLS link from your streaming service, a CDN or a media server. A Zoom meeting or event invitation, or a YouTube or Facebook page link, is a web page, not a video stream, so the app cannot join or play it. For a Zoom meeting, use <i>Desktop capture</i> on the Zoom window, or choose <i>Zoom, OBS or a phone sends to this app</i>.</div>');break;}
      const d=html(`<div class="netin"><div class="line"><label class="field" style="width:110px"><span>Port</span><input class="inp" id="niPort" type="number" min="1024" max="65535"></label><label class="field grow"><span>Stream key</span><input class="inp" id="niKey" spellcheck="false"></label></div>
        <div class="niurl" id="niUrl"></div><div class="hint" id="niState">Not listening yet.</div>
        <div class="hint"><b>Zoom:</b> in the meeting, More → <i>Live on Custom Live Streaming Service</i> (a Zoom Pro account with live streaming switched on in Zoom's settings). Stream URL: <code>rtmp://&lt;address&gt;:<span class="niP"></span>/live</code>, stream key as above. Zoom sends from the internet, so use this computer's <b>public</b> address and ask whoever looks after the church internet to forward port <span class="niP"></span> on the router to this computer. <b>OBS, vMix or a phone on the same network:</b> use the address above.</div></div>`);
      const port=d.querySelector("#niPort"),key=d.querySelector("#niKey");port.value=store.get("niPort",1935);const newKey=()=>{const a="abcdefghjkmnpqrstuvwxyz23456789",b=crypto.getRandomValues(new Uint8Array(16));return "rs-"+[...b].map(x=>a[x%a.length]).join("");};   // 16 random letters/numbers, no look-alikes (easy to type into Zoom or OBS)
      key.value=store.get("niKey","")||newKey();store.set("niKey",key.value);
      const show=async()=>{d.querySelectorAll(".niP").forEach(x=>x.textContent=port.value);let st=null;try{st=await (await fetch(helperHttp()+"/ingest/state",{cache:"no-store"})).json();}catch{}
        const ip=(st&&st.ips&&st.ips[0])||"this-computer";d.querySelector("#niUrl").innerHTML=`Stream URL: <code>rtmp://${ip}:${port.value}/live</code> &nbsp; Key: <code>${key.value.replace(/[<&]/g,"")}</code>`;
        d.querySelector("#niState").textContent=!st?"The app's helper isn't running, so it can't receive a stream.":st.receiving?"✅ Receiving a stream now.":st.on?"Listening: waiting for Zoom (or OBS) to start sending…":"Not listening yet.";};
      port.onchange=()=>{store.set("niPort",+port.value);show();};key.onchange=()=>{key.value=key.value.replace(/[^\w-]/g,"")||newKey();store.set("niKey",key.value);show();};show();
      btn("Add the network input",async()=>{added(await addNetInput(+port.value||1935,key.value||newKey()));});break;}
    case "phone":h("Phone (Blackmagic Camera)","An iPhone with the Blackmagic Camera app sends its picture to this computer over the network. The native engine takes it at full quality.");
      window.TRMWO_bmphone.card(P,{store,toast,helperHttp,inputs:X.inputs,addPhoneInput:X.addPhoneInput,removeInput:X.removeInput});break;
    case "image":h("Image","A picture, flyer or slide (PNG, JPG). For logos over the program use Graphics instead.");
      btn("Choose image(s)…",async()=>{const fs=await pickFiles("image/*",true);let last;for(const f of fs){const url=URL.createObjectURL(f),im=new Image();im.src=url;last=addInput({type:"image",name:f.name.replace(/\.[^.]+$/,"").slice(0,28),el:im,url});}if(last)added(last);});break;
    case "photos":h("Photos","A slideshow of many pictures as one input, with a soft fade between them.");
      html('<div class="grid2"><label class="field"><span>Seconds per photo</span><input class="inp" id="aSecs" type="number" min="1" max="120" value="6"></label><label class="field"><span>Pictures</span><select class="inp" id="aFit"><option value="contain">Whole picture</option><option value="cover">Fill the screen</option></select></label></div><label class="check"><input type="checkbox" id="aLoop" checked> Start again at the end</label>');
      btn("Choose photos…",async()=>{const fs=await pickFiles("image/*",true);if(!fs.length)return;fs.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));added(await addPhotos(fs,+$("#aSecs").value||6,$("#aLoop").checked,$("#aFit").value));});break;
    case "colour":h("Colour","A plain colour, for example behind a speaker or between parts.");
      html('<div class="grid2"><label class="field"><span>Name</span><input class="inp" id="aColName" value="Blue"></label><label class="field"><span>Colour</span><input type="color" id="aCol" value="#123a7a" style="height:34px;width:100%;padding:2px"></label></div>');
      btn("Add colour",()=>added(addInput({type:"color",name:$("#aColName").value||"Colour",color:$("#aCol").value})));break;
    case "audio":h("Audio","Play a music or sound file as its own input with a mixer channel. It is always heard (not only on the program); use the mixer to set its level or mute it.");
      html('<label class="check"><input type="checkbox" id="aLoop"> Repeat</label>');
      btn("Choose audio file(s)…",async()=>{const fs=await pickFiles("audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac",true);let last;for(const f of fs)last=addAudioFile(f,$("#aLoop").checked);if(last)added(last);});break;
    case "audioin":{h("Audio input","A microphone, sound desk or any sound device as its own input with a mixer channel (always heard).");
      const d=html('<label class="field"><span>Sound device</span><select class="inp" id="aDev"><option value="">Loading…</option></select></label>');
      (async()=>{let devs=[];try{devs=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==="audioinput"&&x.deviceId!=="communications");if(!devs.some(x=>x.label)){const t=await navigator.mediaDevices.getUserMedia({audio:true});t.getTracks().forEach(x=>x.stop());devs=(await navigator.mediaDevices.enumerateDevices()).filter(x=>x.kind==="audioinput"&&x.deviceId!=="communications");}}catch{}
        const sel=$("#aDev");if(sel)sel.innerHTML=devs.map((x,i)=>`<option value="${x.deviceId}">${(x.label||"Sound input "+(i+1)).replace(/[<&]/g,"")}</option>`).join("")||'<option value="">No sound devices found</option>';})();
      btn("Add audio input",async()=>{const sel=$("#aDev");try{added(await addAudioInput(sel.value,sel.selectedOptions[0]?.textContent));}catch(e){toast("Couldn't open that sound device: "+(e.message||e.name),5000);}});break;}
    case "title":h("Title","A full-screen title card, for example the service name, a theme or “Please stand for prayer”.");
      html(`<label class="field"><span>Title</span><textarea class="inp" id="aTt" rows="2">Sunday Service</textarea></label><label class="field"><span>Second line (optional)</span><input class="inp" id="aTs" value=""></label>
        <div class="grid2"><label class="field"><span>Font</span><select class="inp" id="aTf">${[...X.WEB_FONTS(),...X.SYS_FONTS(),...X.localFonts()].map(f=>`<option>${f.replace(/[<&]/g,"")}</option>`).join("")}</select></label>
        <label class="field"><span>Text colour</span><input type="color" id="aTc" value="#ffffff" style="height:34px;width:100%;padding:2px"></label>
        <label class="field"><span>Background</span><input type="color" id="aTb" value="#0b1f45" style="height:34px;width:100%;padding:2px"></label>
        <label class="field"><span>Line up</span><select class="inp" id="aTa"><option value="center">Centre</option><option value="left">Left</option></select></label></div>`);
      $("#aTf").value="Montserrat";
      btn("Add title",()=>{const tt={text:$("#aTt").value.trim()||"Title",sub:$("#aTs").value.trim(),fam:$("#aTf").value,fg:$("#aTc").value,bg:$("#aTb").value,align:$("#aTa").value};fontReady(tt.fam,700);added(addTitle(tt));});break;
    case "multi":h("Picture-in-picture / side by side","Show several inputs together: a small picture in a corner, side by side, or a grid.");
      btn("Set up the layout…",()=>{$("#dlgAdd").close();openMulti(null);});break;
    case "frame":h("Camera frames","A designed frame around the live program picture: 7 animated styles (the words and pictures build in and out, every text editable), plus Offering, Announcement, Flyer and Blank frames. The black window of the frame shows the live video.");
      btn("Open the Frame styles menu…",()=>{$("#dlgAdd").close();X.openFrameMenu();});break;
    case "builtin":h("Built-in","Inputs that are always available. Each can be added once.");
      for(const [k,name] of Object.entries(BUILTINS)){const has=X.inputs().some(i=>i.type===k);const b=btn(has?name+" (already added)":name,()=>{const inp=addBuiltin(k);added(inp);},has?"":"primary");b.disabled=has;}break;
  }
}


return {openAddInput,added};
};
