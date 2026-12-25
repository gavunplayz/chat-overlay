import { db } from "./firebase.js";
import { ref, onValue } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
const params=new URLSearchParams(location.search);
const projectId=params.get("id");
const debugMode=params.get("debug")==="1";
const chat=document.getElementById("chat");
const error=document.getElementById("overlay-error");
let debugLine=null;
if(debugMode){debugLine=document.createElement("div");debugLine.style.cssText="position:fixed;top:8px;left:8px;z-index:99999;padding:8px;background:rgba(0,0,0,.8);color:white;font:12px system-ui;max-width:90vw";debugLine.textContent="YouTube: starting";document.body.appendChild(debugLine)}
function setDebug(message){if(debugLine)debugLine.textContent="YouTube: "+message}
if(!projectId){error.classList.remove("hidden")}else{
  let settings={fontSize:16,maxMessages:8,duration:0,showAvatars:true,showPlatform:true,showBadges:true,messageColor:"#f4f6fb",width:520,roles:{}};
  let allMessages={};
  let lastRenderSignature="";
  let expiryTimer=null;
  function escapeHTML(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
  function draw(){
    const now=Date.now();
    const list=Object.entries(allMessages).map(([id,m])=>({...m,id})).filter(m=>!settings.duration||!m.createdAt||now-m.createdAt<settings.duration*1000).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)).slice(-settings.maxMessages);
    const signature=JSON.stringify({settings,list});
    if(signature===lastRenderSignature) return;
    lastRenderSignature=signature;
    chat.innerHTML=list.map(m=>{
      const role=settings.roles[m.role]||settings.roles.normal||{color:"#fff",badge:""};
      const avatar=settings.showAvatars?(m.avatar?`<img class="chat-avatar" src="${escapeHTML(m.avatar)}" alt="" referrerpolicy="no-referrer">`:`<span class="chat-avatar avatar-fallback">${escapeHTML((m.username||"?").slice(0,1).toUpperCase())}</span>`):"";
      const badge=settings.showBadges&&role.badge?`<span class="role-badge" style="background:${escapeHTML(role.color)}25;color:${escapeHTML(role.color)}">${escapeHTML(role.badge)}</span>`:"";
      const platform=settings.showPlatform?`<span class="platform-tag">${escapeHTML(m.platform||"")}</span>`:"";
      return `<article class="chat-message">${avatar}<div class="message-content"><div class="message-meta"><span class="username" style="color:${escapeHTML(role.color||"#fff")}">${escapeHTML(m.username||"Viewer")}</span>${badge}${platform}</div><div class="message-text">${escapeHTML(m.text||"")}</div></div></article>`;
    }).join("");
    chat.style.setProperty("--message-size",settings.fontSize+"px");
    chat.style.setProperty("--message-color",settings.messageColor);
    chat.style.setProperty("--overlay-width",settings.width+"px");
    if(expiryTimer) clearTimeout(expiryTimer);
    if(settings.duration){
      const expirations=list.map(m=>m.createdAt?m.createdAt+settings.duration*1000:Infinity).filter(t=>t>now&&Number.isFinite(t));
      if(expirations.length) expiryTimer=setTimeout(()=>{lastRenderSignature="";draw()},Math.max(50,Math.min(...expirations)-now+25));
    }
  }
  onValue(ref(db,`publicOverlays/${projectId}/settings`),snap=>{if(snap.exists()){settings={...settings,...snap.val()};draw()}else error.classList.remove("hidden")});
  onValue(ref(db,`publicOverlays/${projectId}/messages`),snap=>{allMessages=snap.val()||{};draw()});
  async function pollYouTube(){let delay=10000;try{const response=await fetch("https://chat-overlay-api.gavunblake.workers.dev/api/youtube/poll?projectId="+encodeURIComponent(projectId),{cache:"no-store"});const result=await response.json();if(!response.ok||result.error)throw new Error(result.error||("Worker HTTP "+response.status));if(result.pollingIntervalMillis)delay=Math.max(5000,result.pollingIntervalMillis);setDebug(!result.connected?"No YouTube account is connected to this overlay project.":result.live===false?"Connected to "+(result.channelTitle||"YouTube")+", waiting for a live stream.":"Connected to "+(result.channelTitle||"YouTube")+"; "+(result.written??result.received??0)+" messages received this poll.");}catch(e){setDebug("Polling error: "+e.message);console.warn("[Chat Overlay] YouTube poll failed",e)}setTimeout(pollYouTube,delay)}
  pollYouTube();
}