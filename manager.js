import { auth, db } from "./firebase.js";
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { ref, get, set, update, push, remove, onValue, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";

const $ = id => document.getElementById(id);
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
function showAuthError(action,error){
  console.error(`[Chat Overlay] Firebase Auth ${action} failed:`, {
    code:error?.code||"unknown",
    message:error?.message||String(error),
    error
  });
  status(`${error?.code||"Authentication error"}: ${error?.message||String(error)}`);
}
function setSaveStatus(message){$("save-status").textContent=message}
function safeText(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function randomId(){return crypto.randomUUID().replaceAll("-","").slice(0,20)}
function mergeSettings(value={}){return {...defaults,...value,roles:{...defaultRoles,...(value.roles||{})}}}

$("signin-button").addEventListener("click",async()=>{try{status("Signing in…");await signInWithEmailAndPassword(auth,$("email").value.trim(),$("password").value)}catch(e){showAuthError("sign-in",e)}});
$("signup-button").addEventListener("click",async()=>{try{status("Creating account…");await createUserWithEmailAndPassword(auth,$("email").value.trim(),$("password").value)}catch(e){showAuthError("account creation",e)}});
$("signout-button").addEventListener("click",()=>signOut(auth));

onAuthStateChanged(auth,async user=>{
  currentUser=user;
  $("auth-panel").classList.toggle("hidden",!!user);
  $("app-panel").classList.toggle("hidden",!user);
  $("signout-button").classList.toggle("hidden",!user);
  $("account-label").textContent=user?user.email:"Not signed in";
  if(user) await loadProject(user);
});

async function loadProject(user){
  setSaveStatus("Loading your project…");
  const projectsRef=ref(db,`userProjects/${user.uid}`);
  const snapshot=await get(projectsRef);
  let projects=snapshot.val()||{};
  projectId=Object.keys(projects)[0];
  if(!projectId){
    projectId=randomId();
    await set(ref(db,`userProjects/${user.uid}/${projectId}`),{title:"My Chat Overlay",createdAt:Date.now()});
    await set(ref(db,`publicOverlays/${projectId}/settings`),defaults);
    projects={[projectId]:{title:"My Chat Overlay"}};
  }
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
  catch(e){setSaveStatus("Save failed: "+e.message)}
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
