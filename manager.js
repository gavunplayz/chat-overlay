import { auth, db, app } from "./firebase.js?v=20261224-diagnostic-2";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { ref, get, set, update, push, remove, onValue, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

const $ = id => document.getElementById(id);\nconst API_BASE = "https://chat-overlay-api.gavunblake.workers.dev";
const diagnosticEvents = [];
function diagnosticLog(level, title, details) {
  const event = {time:new Date().toISOString(),level:level,title:title,details:details||{}};
  diagnosticEvents.push(event);
  if (diagnosticEvents.length > 100) diagnosticEvents.shift();
  console[level === "error" ? "error" : "log"]("[Chat Overlay]", event);
  const output = $("diagnostics-output");
  if (output) { output.textContent = diagnosticEvents.map(function(item) { return "["+item.time+"] "+item.level.toUpperCase()+" "+item.title+"\n"+JSON.stringify(item.details,null,2); }).join("\n\n"); output.scrollTop = output.scrollHeight; }
  const summary = $("diagnostics-summary");
  if (summary) summary.textContent = diagnosticEvents.length + " diagnostic events recorded.";
}
function describeError(error) { return {name:error && error.name || null,code:error && error.code || null,message:error && error.message || String(error),customData:error && error.customData || null,stack:error && error.stack || null}; }
function environmentDetails() {
  const o = app.options || {};
  return {build:"2026-12-24-diagnostic-2",pageUrl:location.href,origin:location.origin,online:navigator.onLine,browser:navigator.userAgent,projectId:o.projectId || null,appId:o.appId || null,authDomain:o.authDomain || null,databaseURL:o.databaseURL || null,apiKeyPresent:!!o.apiKey,apiKeyLength:o.apiKey ? o.apiKey.length : 0,apiKeyPreview:o.apiKey ? o.apiKey.slice(0,6)+"…"+o.apiKey.slice(-4) : "MISSING",authInitialized:!!auth,databaseInitialized:!!db};
}
function showAuthError(action,error) { diagnosticLog("error","Firebase Auth "+action+" failed",describeError(error)); status((error && error.code || "Authentication error")+": "+(error && error.message || String(error))); }
window.addEventListener("error",function(e){diagnosticLog("error","Uncaught browser error",{message:e.message,file:e.filename,line:e.lineno,column:e.colno,error:describeError(e.error)});});
window.addEventListener("unhandledrejection",function(e){diagnosticLog("error","Unhandled asynchronous error",describeError(e.reason));});
diagnosticLog("info","Manager script loaded",environmentDetails());
$("run-diagnostics")?.addEventListener("click",function(){
  const o=app.options||{};
  diagnosticLog("info","Manual configuration check",{build:"2026-12-24-diagnostic-2",pageUrl:location.href,projectId:o.projectId,appId:o.appId,authDomain:o.authDomain,databaseURL:o.databaseURL,apiKeyPresent:!!o.apiKey,apiKeyLength:o.apiKey?o.apiKey.length:0,apiKeyPreview:o.apiKey?o.apiKey.slice(0,6)+"…"+o.apiKey.slice(-4):"MISSING",authInitialized:!!auth,databaseInitialized:!!db,projectIdMatchesAuthDomain:o.projectId===String(o.authDomain||"").replace(".firebaseapp.com","")});
});
$("copy-diagnostics")?.addEventListener("click",async function(){
  try { await navigator.clipboard.writeText(JSON.stringify({environment:environmentDetails(),events:diagnosticEvents},null,2)); $("copy-diagnostics").textContent="Copied diagnostics"; }
  catch(error) { diagnosticLog("error","Copy diagnostics failed",describeError(error)); }
});
const defaultRoles = {
  normal:{label:"Normal",color:"#ffffff",badge:""},
  moderator:{label:"Moderator",color:"#55b9ff",badge:"MOD"},
  member:{label:"Member / Subscriber",color:"#4bd39a",badge:"MEMBER"},
  verified:{label:"Verified",color:"#f3cf5c",badge:"✓"},
  owner:{label:"Owner",color:"#d58aff",badge:"OWNER"},
  vip:{label:"VIP",color:"#ffad62",badge:"VIP"}
};
let currentUser=null, projectId=null, settings={}, messageListener=null, saving=false;
const defaults = {fontSize:16,maxMessages:8,duration:0,showAvatars:true,showPlatform:true,showBadges:true,messageColor:"#f4f6fb",width:520,roles:defaultRoles};

function status(message){$("auth-status").textContent=message}
function setSaveStatus(message){$("save-status").textContent=message}
function safeText(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function randomId(){return crypto.randomUUID().replaceAll("-","").slice(0,20)}
function mergeSettings(value={}){return {...defaults,...value,roles:{...defaultRoles,...(value.roles||{})}}}

$("signin-button").addEventListener("click",async()=>{diagnosticLog("info","Sign-in requested",{emailPresent:!!$("email").value.trim(),passwordPresent:!!$("password").value});try{status("Signing in…");await signInWithEmailAndPassword(auth,$("email").value.trim(),$("password").value);diagnosticLog("info","Sign-in succeeded",{});}catch(e){showAuthError("sign-in",e)}});
$("signup-button").addEventListener("click",async()=>{diagnosticLog("info","Account creation requested",{emailPresent:!!$("email").value.trim(),passwordPresent:!!$("password").value});try{status("Creating account…");await createUserWithEmailAndPassword(auth,$("email").value.trim(),$("password").value);diagnosticLog("info","Account creation succeeded",{});}catch(e){showAuthError("account creation",e)}});
$("signout-button").addEventListener("click",async()=>{try{await signOut(auth);diagnosticLog("info","Sign-out succeeded",{});}catch(error){diagnosticLog("error","Sign-out failed",describeError(error));}});

onAuthStateChanged(auth,async user=>{
  diagnosticLog("info","Auth state changed",{signedIn:!!user,uidPresent:!!(user&&user.uid)});
  currentUser=user;
  $("auth-panel").classList.toggle("hidden",!!user);
  $("app-panel").classList.toggle("hidden",!user);
  $("signout-button").classList.toggle("hidden",!user);
  $("account-label").textContent=user?user.email:"Not signed in";
  if(user) { try { await loadProject(user); await refreshTwitchStatus(); await refreshYouTubeStatus(); } catch(error) { diagnosticLog("error","Project loading failed",describeError(error)); setSaveStatus("Project load failed: "+(error.code||error.message)); } }
},error=>{diagnosticLog("error","Auth state listener failed",describeError(error));status((error.code||"Auth listener error")+": "+error.message);});

async function loadProject(user){
  setSaveStatus("Loading your project…");
  const projectsRef=ref(db,`userProjects/${user.uid}`);
  diagnosticLog("info","Reading project list",{path:"userProjects/"+user.uid});
  const snapshot=await get(projectsRef);
  diagnosticLog("info","Project list read completed",{exists:snapshot.exists(),hasValue:!!snapshot.val()});
  let projects=snapshot.val()||{};
  projectId=Object.keys(projects)[0];
  if(!projectId){
    projectId=randomId();
    await set(ref(db,`userProjects/${user.uid}/${projectId}`),{title:"My Chat Overlay",createdAt:Date.now()});
    await set(ref(db,`publicOverlays/${projectId}/settings`),defaults);
    projects={[projectId]:{title:"My Chat Overlay"}};
  }
  await set(ref(db,`projectOwners/${projectId}`),user.uid);
  $("project-title").textContent=projects[projectId]?.title||"My Chat Overlay";
  const settingsSnap=await get(ref(db,`publicOverlays/${projectId}/settings`));
  settings=mergeSettings(settingsSnap.val()||{});
  applySettingsToForm();
  $("overlay-url").value=new URL(`overlay.html?id=${projectId}`,location.href).href;
  subscribePreview();
  setSaveStatus("Settings loaded.");
}

function applySettingsToForm(){
  $("font-size").value=settings.fontSize;$("max-messages").value=settings.maxMessages;$("duration").value=settings.duration;
  $("show-avatars").checked=settings.showAvatars;$("show-platform").checked=settings.showPlatform;$("show-badges").checked=settings.showBadges;
  $("message-color").value=settings.messageColor;$("overlay-width").value=settings.width;
  updateRangeLabels();renderRoleInputs();
}
function updateRangeLabels(){
  $("font-size-value").textContent=$("font-size").value+"px";
  $("max-messages-value").textContent=$("max-messages").value;
  $("duration-value").textContent=$("duration").value==="0"?"0 (stay until pushed)":$("duration").value+"s";
  $("width-value").textContent=$("overlay-width").value+"px";
}
["font-size","max-messages","duration","overlay-width"].forEach(id=>$(id).addEventListener("input",updateRangeLabels));
function renderRoleInputs(){
  $("role-list").innerHTML=Object.entries(settings.roles).map(([key,role])=>`<div class="role-row"><span class="role-name">${safeText(role.label)}</span><input type="text" data-role="${key}" data-field="badge" aria-label="${safeText(role.label)} badge" placeholder="Badge" value="${safeText(role.badge)}"><input type="color" data-role="${key}" data-field="color" aria-label="${safeText(role.label)} color" value="${role.color}"></div>`).join("");
  $("role-list").querySelectorAll("input").forEach(input=>input.addEventListener("change",()=>{settings.roles[input.dataset.role][input.dataset.field]=input.value;saveSettings()}));
}
function readForm(){
  settings={...settings,fontSize:+$("font-size").value,maxMessages:+$("max-messages").value,duration:+$("duration").value,
    showAvatars:$("show-avatars").checked,showPlatform:$("show-platform").checked,showBadges:$("show-badges").checked,
    messageColor:$("message-color").value,width:+$("overlay-width").value};
}
async function saveSettings(){
  if(!currentUser||!projectId||saving)return;
  readForm();saving=true;setSaveStatus("Saving…");
  try{await set(ref(db,`publicOverlays/${projectId}/settings`),settings);setSaveStatus("Saved just now.");}
  catch(e){diagnosticLog("error","Saving settings failed",describeError(e));setSaveStatus("Save failed: "+(e.code||e.message))}
  finally{saving=false}
}
$("save-settings").addEventListener("click",saveSettings);
["font-size","max-messages","duration","show-avatars","show-platform","show-badges","message-color","overlay-width"].forEach(id=>$(id).addEventListener("change",saveSettings));
$("copy-url").addEventListener("click",async()=>{try{await navigator.clipboard.writeText($("overlay-url").value);$("copy-url").textContent="Copied!";setTimeout(()=>$("copy-url").textContent="Copy URL",1400)}catch{$("overlay-url").select()}});
function subscribePreview(){
  if(messageListener)messageListener();
  messageListener=onValue(ref(db,`publicOverlays/${projectId}/messages`),snap=>renderMessages($("manager-preview"),snap.val()||{},settings,true));
}
function renderMessages(container,raw,config,isPreview=false){
  const messages=Object.entries(raw).map(([id,m])=>({...m,id})).sort((a,b)=>(a.createdAt||0)-(b.createdAt||0)).slice(-config.maxMessages);
  container.innerHTML=messages.map(m=>messageHTML(m,config)).join("");
  container.style.setProperty("--message-size",config.fontSize+"px");container.style.setProperty("--message-color",config.messageColor);
  container.style.setProperty("--overlay-width",config.width+"px");
  if(!isPreview)container.scrollTop=container.scrollHeight;
}
function messageHTML(m,config){
  const role=config.roles[m.role]||config.roles.normal||defaultRoles.normal;
  const badge=config.showBadges&&role.badge?`<span class="role-badge" style="background:${safeText(role.color)}25;color:${safeText(role.color)}">${safeText(role.badge)}</span>`:"";
  const platform=config.showPlatform?`<span class="platform-tag">${safeText(m.platform||"Test")}</span>`:"";
  const avatar=config.showAvatars?(m.avatar? `<img class="chat-avatar" src="${safeText(m.avatar)}" alt="" referrerpolicy="no-referrer">`:`<span class="chat-avatar avatar-fallback">${safeText((m.username||"?").slice(0,1).toUpperCase())}</span>`):"";
  return `<article class="chat-message">${avatar}<div class="message-content"><div class="message-meta"><span class="username" style="color:${safeText(role.color)}">${safeText(m.username||"Viewer")}</span>${badge}${platform}</div><div class="message-text">${safeText(m.text||"")}</div></div></article>`;
}
async function sendTest(platform){
  if(!projectId)return;
  const samples=platform==="YouTube"?[
    {username:"StreamViewer",role:"normal",text:"Hey! Love the stream!",platform:"YouTube"},
    {username:"ChannelMember",role:"member",text:"Another great stream!",platform:"YouTube"}
  ]:[{username:"ModFriend",role:"moderator",text:"Welcome everyone!",platform:"Twitch"},{username:"VerifiedCreator",role:"verified",text:"Hello chat 👋",platform:"Twitch"}];
  const item=samples[Math.floor(Math.random()*samples.length)];
  await push(ref(db,`publicOverlays/${projectId}/messages`),{...item,createdAt:Date.now(),test:true});
}
$("test-youtube").addEventListener("click",()=>sendTest("YouTube"));
$("test-twitch").addEventListener("click",()=>sendTest("Twitch"));
$("clear-chat").addEventListener("click",async()=>{if(projectId)await remove(ref(db,`publicOverlays/${projectId}/messages`))});
\n
async function apiRequest(path, options={}) {
  if(!currentUser) throw new Error("Sign in first.");
  const idToken=await currentUser.getIdToken();
  const response=await fetch(API_BASE+path,{...options,headers:{"authorization":"Bearer "+idToken,"content-type":"application/json",...(options.headers||{})}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(data.error||("API request failed ("+response.status+")"));
  return data;
}
async function refreshTwitchStatus(){
  try {
    const result=await apiRequest("/api/twitch/status");
    $("twitch-state").textContent=result.connected?"Connected as @"+(result.account?.login||"Twitch user"):"Not connected";
    $("connect-twitch").textContent=result.connected?"Disconnect Twitch":"Connect Twitch";
    $("connect-twitch").dataset.connected=result.connected?"true":"false";
  } catch(error) {
    $("twitch-state").textContent="Backend not ready: "+error.message;
    diagnosticLog("error","Twitch status check failed",describeError(error));
  }
}
$("connect-twitch").addEventListener("click",async()=>{
  try {
    if($("connect-twitch").dataset.connected==="true"){
      await apiRequest("/api/twitch/disconnect",{method:"POST",body:"{}"});
      await refreshTwitchStatus();
      return;
    }
    $("connect-twitch").disabled=true;
    $("twitch-state").textContent="Starting secure Twitch authorization…";
    const result=await apiRequest("/auth/twitch/start",{method:"POST",body:"{}"});
    if(!result.url) throw new Error("Backend did not return a Twitch authorization URL.");
    location.href=result.url;
  } catch(error) {
    $("twitch-state").textContent="Connection failed: "+error.message;
    diagnosticLog("error","Twitch connection failed",describeError(error));
  } finally { $("connect-twitch").disabled=false; }
});


async function refreshYouTubeStatus(){
  try {
    const result=await apiRequest("/api/youtube/status");
    $("youtube-state").textContent=result.connected?"Connected: "+(result.account?.channelTitle||"YouTube channel"):"Not connected";
    $("connect-youtube").textContent=result.connected?"Disconnect YouTube":"Connect YouTube";
    $("connect-youtube").dataset.connected=result.connected?"true":"false";
  } catch(error) {
    $("youtube-state").textContent="Backend error: "+error.message;
    diagnosticLog("error","YouTube status check failed",describeError(error));
  }
}
$("connect-youtube").addEventListener("click",async()=>{
  try {
    if($("connect-youtube").dataset.connected==="true"){
      await apiRequest("/api/youtube/disconnect",{method:"POST",body:"{}"});
      await refreshYouTubeStatus();
      return;
    }
    $("connect-youtube").disabled=true;
    $("youtube-state").textContent="Starting Google authorization…";
    const result=await apiRequest("/auth/youtube/start",{method:"POST",body:"{}"});
    if(!result.url) throw new Error("Backend did not return a Google authorization URL.");
    location.href=result.url;
  } catch(error) {
    $("youtube-state").textContent="Connection failed: "+error.message;
    diagnosticLog("error","YouTube connection failed",describeError(error));
  } finally { $("connect-youtube").disabled=false; }
});
async function pollYouTubeChat(){
  if(!projectId||!currentUser)return;
  try {
    const result=await apiRequest("/api/youtube/poll?projectId="+encodeURIComponent(projectId));
    if(result.connected&&result.live===false) $("youtube-state").textContent="Connected; waiting for a live broadcast.";
  } catch(error) { diagnosticLog("error","YouTube chat poll failed",describeError(error)); }
}
// YouTube polling is performed by the browser-source overlay.
