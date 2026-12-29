const TWITCH_API = "https://api.twitch.tv/helix";
const TWITCH_AUTH = "https://id.twitch.tv/oauth2";
const TWITCH_CLIENT_ID = "qw73sxtizccnbynwsl00y3tep2v5k8";
const TWITCH_REDIRECT_URI = "https://chat-overlay-api.gavunblake.workers.dev/auth/twitch/callback";
const TWITCH_EVENTSUB_CALLBACK_URL = "https://chat-overlay-api.gavunblake.workers.dev/webhooks/twitch";
const FIREBASE_AUTH = "https://identitytoolkit.googleapis.com/v1";
// Keep the Worker on the exact public Web API key shown in this Firebase project. This avoids stale Cloudflare dashboard variables overriding it.
const FIREBASE_WEB_API_KEY = "AIzaSyCJXVD-K8Yske7pQHFku4PuFsdL6U5Zjzc";
const FIREBASE_DATABASE_URL = "https://race-racing-leauge-default-rtdb.firebaseio.com";
const encoder = new TextEncoder();

const GOOGLE_AUTH = "https://oauth2.googleapis.com";
const GOOGLE_AUTHORIZE = "https://accounts.google.com/o/oauth2/v2/auth";
function getGoogleClientId(env) { const value=String(env.GOOGLE_CLIENT_ID || "").trim(); return value.replace("https://","").replace("http://","").replaceAll("/",""); }
const YOUTUBE_API = "https://www.googleapis.com/youtube/v3";
async function youtubeFetch(path, token) {
  const response=await fetch(YOUTUBE_API+path,{headers:{authorization:"Bearer "+token}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error("YouTube API "+response.status+": "+(data.error?.message||JSON.stringify(data)));
  return data;
}
async function refreshGoogleToken(env, record, uid) {
  if(record.expiresAt>Date.now()+60000) return await decryptToken(env,record.accessToken);
  const refreshToken=await decryptToken(env,record.refreshToken);
  const response=await fetch(GOOGLE_AUTH+"/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:getGoogleClientId(env),client_secret:env.GOOGLE_CLIENT_SECRET,refresh_token:refreshToken,grant_type:"refresh_token"})});
  const data=await response.json();
  if(!response.ok) throw new Error("Google token refresh failed: "+JSON.stringify(data));
  record.accessToken=await encryptToken(env,data.access_token);
  record.expiresAt=Date.now()+data.expires_in*1000;
  await dbRequest(env,"chatOverlayPrivate/connections/"+uid+"/youtube",{method:"PUT",body:JSON.stringify(record)});
  return data.access_token;
}
function htmlResult(title,message){return new Response("<!doctype html><meta name='viewport' content='width=device-width'><title>"+title+"</title><body style='font:16px system-ui;background:#111827;color:white;padding:32px'><h1>"+title+"</h1><p>"+message+"</p><p>You can return to your Chat Overlay manager.</p></body>",{headers:{"content-type":"text/html; charset=utf-8"}});}


function json(data, status=200) {
  return new Response(JSON.stringify(data), {status, headers:{"content-type":"application/json; charset=utf-8","access-control-allow-origin":"*","access-control-allow-headers":"authorization,content-type,cache-control","access-control-allow-methods":"GET,POST,OPTIONS"}});
}
function base64url(input) {
  const bytes = typeof input === "string" ? encoder.encode(input) : new Uint8Array(input);
  let binary=""; for (const b of bytes) binary+=String.fromCharCode(b);
  return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
function fromBase64url(value) { return Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")),c=>c.charCodeAt(0)); }
async function firebaseAdminToken(env) {
  if(!env.FIREBASE_SERVICE_ACCOUNT_JSON) throw new Error("Missing Cloudflare secret FIREBASE_SERVICE_ACCOUNT_JSON.");
  const sa=JSON.parse(env.FIREBASE_SERVICE_ACCOUNT_JSON);
  if(!sa.private_key||!sa.client_email) throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is missing private_key or client_email. Re-add the complete Firebase service-account JSON as a Cloudflare secret.");
  const now=Math.floor(Date.now()/1000);
  const header=base64url(JSON.stringify({alg:"RS256",typ:"JWT"}));
  const payload=base64url(JSON.stringify({iss:sa.client_email,sub:sa.client_email,aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600,scope:"https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email"}));
  const unsigned=header+"."+payload;
  const pem=sa.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,"");
  const key=await crypto.subtle.importKey("pkcs8",fromBase64url(pem),{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);
  const signature=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,encoder.encode(unsigned));
  const assertion=unsigned+"."+base64url(signature);
  const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion})});
  const result=await response.json();
  if(!response.ok) throw new Error("Firebase service-account token failed: "+JSON.stringify(result));
  return result.access_token;
}
async function dbRequest(env,path,options={}) {
  const token=await firebaseAdminToken(env);
  const url=FIREBASE_DATABASE_URL.replace(/\/$/,"")+"/"+path.replace(/^\//,"")+".json?access_token="+encodeURIComponent(token);
  const response=await fetch(url,{...options,headers:{"content-type":"application/json",...(options.headers||{})}});
  const text=await response.text();
  if(!response.ok) throw new Error("Firebase database request failed ("+response.status+"): "+text);
  return text ? JSON.parse(text) : null;
}
async function encryptToken(env,value) {
  const raw=await crypto.subtle.digest("SHA-256",encoder.encode(env.TOKEN_ENCRYPTION_KEY));
  const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["encrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,encoder.encode(value));
  return {iv:base64url(iv),data:base64url(ciphertext)};
}
async function decryptToken(env,record) {
  const raw=await crypto.subtle.digest("SHA-256",encoder.encode(env.TOKEN_ENCRYPTION_KEY));
  const key=await crypto.subtle.importKey("raw",raw,"AES-GCM",false,["decrypt"]);
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromBase64url(record.iv)},key,fromBase64url(record.data));
  return new TextDecoder().decode(plain);
}
async function firebaseUid(request,env) {
  const auth=request.headers.get("authorization")||"";
  const idToken=auth.startsWith("Bearer ")?auth.slice(7):"";
  if(!idToken) throw new Error("Sign in to Chat Overlay first.");
  const response=await fetch(FIREBASE_AUTH+"/accounts:lookup?key="+encodeURIComponent(FIREBASE_WEB_API_KEY),{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({idToken})});
  const result=await response.json().catch(()=>({}));
  if(!response.ok||!result.users?.[0]?.localId) {
    const firebaseMessage=result.error?.message||result.error?.errors?.[0]?.message||"No Firebase user was returned.";
    throw new Error("Firebase token verification failed (HTTP "+response.status+"): "+firebaseMessage+". The Worker is using the Firebase Web API key configured in its source.");
  }
  return result.users[0].localId;
}
async function getTwitchAppAccessToken(env) {
  if(!env.TWITCH_CLIENT_SECRET) throw new Error("Missing Cloudflare secret TWITCH_CLIENT_SECRET.");
  const response=await fetch(TWITCH_AUTH+"/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:TWITCH_CLIENT_ID,client_secret:env.TWITCH_CLIENT_SECRET,grant_type:"client_credentials"})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok||!data.access_token) throw new Error("Twitch app-token request failed ("+response.status+"): "+JSON.stringify(data));
  return data.access_token;
}
async function twitchFetch(path,token,env,method="GET",body) {
  const response=await fetch(TWITCH_API+path,{method,headers:{"Client-Id":TWITCH_CLIENT_ID,"Authorization":"Bearer "+token,"content-type":"application/json"},body:body?JSON.stringify(body):undefined});
  const result=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error("Twitch API "+response.status+": "+JSON.stringify(result));
  return result;
}
async function handle(request,env) {
  const url=new URL(request.url);
  if(request.method==="OPTIONS") return new Response(null,{headers:{"access-control-allow-origin":"*","access-control-allow-headers":"authorization,content-type,cache-control","access-control-allow-methods":"GET,POST,OPTIONS"}});
  if(url.pathname==="/health") return json({ok:true,service:"Chat Overlay Twitch API",version:"1.0.0"});

  if(url.pathname==="/auth/youtube/start"&&request.method==="POST") {
    const uid=await firebaseUid(request,env);
    const state=base64url(crypto.getRandomValues(new Uint8Array(32)));
    await dbRequest(env,"chatOverlayPrivate/youtubeOAuthStates/"+state,{method:"PUT",body:JSON.stringify({uid,createdAt:Date.now(),expiresAt:Date.now()+600000})});
    const params=new URLSearchParams({client_id:getGoogleClientId(env),redirect_uri:env.GOOGLE_REDIRECT_URI,response_type:"code",scope:"https://www.googleapis.com/auth/youtube.readonly",access_type:"offline",prompt:"consent",state});
    return json({url:GOOGLE_AUTHORIZE+"?"+params.toString()});
  }
  if(url.pathname==="/auth/youtube/callback"&&request.method==="GET") {
    const code=url.searchParams.get("code"),state=url.searchParams.get("state");
    if(!code||!state) return htmlResult("YouTube not connected","Authorization was cancelled or missing parameters.");
    const saved=await dbRequest(env,"chatOverlayPrivate/youtubeOAuthStates/"+state);
    if(!saved||saved.expiresAt<Date.now()) return new Response("YouTube authorization state expired. Return to Chat Overlay and try again.",{status:400});
    await dbRequest(env,"chatOverlayPrivate/youtubeOAuthStates/"+state,{method:"DELETE"});
    const response=await fetch(GOOGLE_AUTH+"/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:getGoogleClientId(env),client_secret:env.GOOGLE_CLIENT_SECRET,code,grant_type:"authorization_code",redirect_uri:env.GOOGLE_REDIRECT_URI})});
    const token=await response.json();
    if(!response.ok) return new Response("Google token exchange failed: "+JSON.stringify(token),{status:502});
    if(!token.refresh_token) return new Response("Google did not return a refresh token. Disconnect Chat Overlay in your Google Account permissions and reconnect.",{status:502});
    const access=await youtubeFetch("/channels?part=snippet&mine=true",token.access_token);
    const channel=access.items?.[0];
    if(!channel) return new Response("No YouTube channel was found on this Google account.",{status:400});
    const record={platform:"youtube",channelId:channel.id,channelTitle:channel.snippet?.title||"YouTube channel",accessToken:await encryptToken(env,token.access_token),refreshToken:await encryptToken(env,token.refresh_token),expiresAt:Date.now()+token.expires_in*1000,connectedAt:Date.now(),liveChatId:null,nextPageToken:null};
    await dbRequest(env,"chatOverlayPrivate/connections/"+saved.uid+"/youtube",{method:"PUT",body:JSON.stringify(record)});
    return Response.redirect("https://gavunplayz.github.io/chat-overlay/manager.html?youtube=connected&owner="+encodeURIComponent(saved.uid.slice(-6)),303);
  }
  if(url.pathname==="/api/youtube/status"&&request.method==="GET") {
    const uid=await firebaseUid(request,env);
    const path="chatOverlayPrivate/connections/"+uid+"/youtube";
    const record=await dbRequest(env,path);
    const callbackUid=url.searchParams.get("callbackUid")||"";
    const debug={
      databaseRead:"success",
      checkedPath:"chatOverlayPrivate/connections/{signed-in-uid}/youtube",
      signedInUidSuffix:uid.slice(-6),
      callbackUidSuffix:callbackUid?callbackUid.slice(-6):null,
      uidMatchesCallback:callbackUid?callbackUid===uid:null,
      recordFound:!!record,
      recordType:record===null?"null":Array.isArray(record)?"array":typeof record,
      hasChannelTitle:!!record?.channelTitle,
      hasChannelId:!!record?.channelId,
      hasRefreshToken:!!record?.refreshToken,
      recordPlatform:record?.platform||null
    };
    return new Response(JSON.stringify({connected:!!record,debug,account:record?{channelTitle:record.channelTitle,channelId:record.channelId}:null}),{headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store, no-cache, must-revalidate","access-control-allow-origin":"*","access-control-allow-headers":"authorization,content-type,cache-control","access-control-allow-methods":"GET,POST,OPTIONS"}});
  }
  if(url.pathname==="/api/youtube/disconnect"&&request.method==="POST") {
    const uid=await firebaseUid(request,env);
    await dbRequest(env,"chatOverlayPrivate/connections/"+uid+"/youtube",{method:"DELETE"});
    return json({ok:true,connected:false});
  }
  if(url.pathname==="/api/youtube/poll"&&request.method==="GET") {
    const projectId=url.searchParams.get("projectId");
    if(!projectId||!/^[a-zA-Z0-9_-]{8,64}$/.test(projectId)) return json({error:"Invalid project ID"},400);
    const uid=await dbRequest(env,"projectOwners/"+projectId);
    if(!uid) return json({ok:true,connected:false});
    const record=await dbRequest(env,"chatOverlayPrivate/connections/"+uid+"/youtube");
    if(!record) return json({ok:true,connected:false});
    const token=await refreshGoogleToken(env,record,uid);
    if(!record.liveChatId) {
      const broadcasts=await youtubeFetch("/liveBroadcasts?part=snippet&broadcastStatus=active",token);
      record.liveChatId=broadcasts.items?.find(item=>item.snippet?.channelId===record.channelId)?.snippet?.liveChatId||null;
      record.nextPageToken=null;
      if(!record.liveChatId) return json({ok:true,connected:true,live:false,channelTitle:record.channelTitle});
    }
    const qs=new URLSearchParams({liveChatId:record.liveChatId,part:"snippet,authorDetails",maxResults:"200"});
    if(record.nextPageToken) qs.set("pageToken",record.nextPageToken);
    const messages=await youtubeFetch("/liveChat/messages?"+qs.toString(),token);
    record.nextPageToken=messages.nextPageToken||record.nextPageToken;
    record.pollingIntervalMillis=messages.pollingIntervalMillis||5000;
    await dbRequest(env,"chatOverlayPrivate/connections/"+uid+"/youtube",{method:"PUT",body:JSON.stringify(record)});
    let written=0;
    for(const item of (messages.items||[])) {
      const snippet=item.snippet||{}, author=item.authorDetails||{};
      const msg={platform:"YouTube",username:author.displayName||"Viewer",text:snippet.displayMessage||"",role:author.isChatOwner?"owner":author.isChatModerator?"moderator":author.isChatSponsor?"member":"normal",createdAt:snippet.publishedAt?Date.parse(snippet.publishedAt):Date.now(),avatar:author.profileImageUrl||null,platformUserId:author.channelId||null};
      await dbRequest(env,"publicOverlays/"+projectId+"/messages/"+base64url(item.id||crypto.randomUUID()),{method:"PUT",body:JSON.stringify(msg)});
      written++;
    }
    return json({ok:true,connected:true,live:true,received:(messages.items||[]).length,written,pollingIntervalMillis:record.pollingIntervalMillis});
  }
  if(url.pathname==="/auth/twitch/start"&&request.method==="POST") {
    const uid=await firebaseUid(request,env);
    const state=base64url(crypto.getRandomValues(new Uint8Array(32)));
    await dbRequest(env,"chatOverlayPrivate/oauthStates/"+state,{method:"PUT",body:JSON.stringify({uid,createdAt:Date.now(),expiresAt:Date.now()+600000})});
    const params=new URLSearchParams({client_id:TWITCH_CLIENT_ID,redirect_uri:TWITCH_REDIRECT_URI,response_type:"code",scope:"user:read:chat user:bot",state});
    return json({url:TWITCH_AUTH+"/authorize?"+params.toString()});
  }
  if(url.pathname==="/auth/twitch/callback"&&request.method==="GET") {
    const code=url.searchParams.get("code"),state=url.searchParams.get("state");
    const oauthError=url.searchParams.get("error");
    const oauthErrorDescription=url.searchParams.get("error_description");
    if(oauthError) return htmlResult("Twitch authorization failed",oauthErrorDescription||oauthError);
    if(!code||!state) {
      const received=[...url.searchParams.keys()].join(", ")||"none";
      return htmlResult("Twitch authorization incomplete","The callback did not receive the required code and state parameters. Parameters received: "+received+". Check that the Twitch Developer Console OAuth Redirect URL exactly matches "+TWITCH_REDIRECT_URI+".");
    }
    const saved=await dbRequest(env,"chatOverlayPrivate/oauthStates/"+state);
    if(!saved||saved.expiresAt<Date.now()) return new Response("Authorization state expired. Return to Chat Overlay and try again.",{status:400});
    await dbRequest(env,"chatOverlayPrivate/oauthStates/"+state,{method:"DELETE"});
    const tokenResponse=await fetch(TWITCH_AUTH+"/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({client_id:TWITCH_CLIENT_ID,client_secret:env.TWITCH_CLIENT_SECRET,code,grant_type:"authorization_code",redirect_uri:TWITCH_REDIRECT_URI})});
    const tokenData=await tokenResponse.json();
    if(!tokenResponse.ok) return new Response("Twitch token exchange failed: "+JSON.stringify(tokenData),{status:502});
    const userData=await twitchFetch("/users",tokenData.access_token,env);
    const twitchUser=userData.data?.[0];
    if(!twitchUser) return new Response("Could not identify the authorized Twitch account.",{status:502});
    const encryptedAccess=await encryptToken(env,tokenData.access_token);
    const encryptedRefresh=await encryptToken(env,tokenData.refresh_token);
    await dbRequest(env,"chatOverlayPrivate/connections/"+saved.uid+"/twitch",{method:"PUT",body:JSON.stringify({platform:"twitch",accountId:twitchUser.id,login:twitchUser.login,displayName:twitchUser.display_name,accessToken:encryptedAccess,refreshToken:encryptedRefresh,scope:tokenData.scope||[],expiresAt:Date.now()+tokenData.expires_in*1000,connectedAt:Date.now()})});
    try {
      const appToken=await getTwitchAppAccessToken(env);
      await twitchFetch("/eventsub/subscriptions",appToken,env,"POST",{type:"channel.chat.message",version:"1",condition:{broadcaster_user_id:twitchUser.id,user_id:twitchUser.id},transport:{method:"webhook",callback:TWITCH_EVENTSUB_CALLBACK_URL,secret:env.TWITCH_EVENTSUB_SECRET}});
    } catch(error) {
      await dbRequest(env,"chatOverlayPrivate/connections/"+saved.uid+"/twitch/eventsubError",{method:"PUT",body:JSON.stringify({message:error.message,at:Date.now()})});
    }
    return new Response("<!doctype html><meta name='viewport' content='width=device-width'><title>Twitch connected</title><body style='font:16px system-ui;background:#111827;color:white;padding:32px'><h1>Twitch account connected</h1><p>You can return to your Chat Overlay manager.</p><script>setTimeout(()=>{try{window.close()}catch(e){}},1800)</script></body>",{headers:{"content-type":"text/html; charset=utf-8"}});
  }
  if(url.pathname==="/api/twitch/status"&&request.method==="GET") {
    const uid=await firebaseUid(request,env);
    const path="chatOverlayPrivate/connections/"+uid+"/twitch";
    const record=await dbRequest(env,path);
    let eventsub={status:"not_connected"};
    if(record) {
      try {
        if(!env.TWITCH_EVENTSUB_SECRET) throw new Error("Missing Cloudflare secret TWITCH_EVENTSUB_SECRET.");
        const token=await getTwitchAppAccessToken(env);
        const listed=await twitchFetch("/eventsub/subscriptions?user_id="+encodeURIComponent(record.accountId),token,env);
        let sub=(listed.data||[]).find(s=>s.type==="channel.chat.message"&&s.condition?.broadcaster_user_id===record.accountId&&s.condition?.user_id===record.accountId);
        if(!sub) {
          const created=await twitchFetch("/eventsub/subscriptions",token,env,"POST",{type:"channel.chat.message",version:"1",condition:{broadcaster_user_id:record.accountId,user_id:record.accountId},transport:{method:"webhook",callback:TWITCH_EVENTSUB_CALLBACK_URL,secret:env.TWITCH_EVENTSUB_SECRET}});
          sub=created.data?.[0]||null;
        }
        eventsub={status:sub?.status||"unknown",subscriptionId:sub?.id||null,callback:TWITCH_EVENTSUB_CALLBACK_URL,lastError:null};
        await dbRequest(env,path+"/eventsubStatus",{method:"PUT",body:JSON.stringify({...eventsub,checkedAt:Date.now()})});
        if(record.eventsubError) await dbRequest(env,path+"/eventsubError",{method:"DELETE"});
      } catch(error) {
        eventsub={status:"error",lastError:error.message,callback:TWITCH_EVENTSUB_CALLBACK_URL};
        await dbRequest(env,path+"/eventsubError",{method:"PUT",body:JSON.stringify({message:error.message,at:Date.now()})});
      }
      const savedError=await dbRequest(env,path+"/eventsubError");
      if(savedError?.message) eventsub.lastError=savedError.message;
    }
    return json({connected:!!record,account:record?{login:record.login,displayName:record.displayName,accountId:record.accountId}:null,eventsub});
  }
  if(url.pathname==="/api/twitch/disconnect"&&request.method==="POST") {
    const uid=await firebaseUid(request,env);
    await dbRequest(env,"chatOverlayPrivate/connections/"+uid+"/twitch",{method:"DELETE"});
    return json({ok:true,connected:false});
  }
  if(url.pathname==="/webhooks/twitch"&&request.method==="POST") {
    const raw=await request.text();
    const id=request.headers.get("Twitch-Eventsub-Message-Id")||"";
    const timestamp=request.headers.get("Twitch-Eventsub-Message-Timestamp")||"";
    const signature=request.headers.get("Twitch-Eventsub-Message-Signature")||"";
    const key=await crypto.subtle.importKey("raw",encoder.encode(env.TWITCH_EVENTSUB_SECRET),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    const digest=await crypto.subtle.sign("HMAC",key,encoder.encode(id+timestamp+raw));
    const expected="sha256="+Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,"0")).join("");
    if(!id||!timestamp||!signature||signature!==expected) return new Response("Invalid signature",{status:403});
    const message=JSON.parse(raw);
    if(message.challenge) return new Response(message.challenge,{headers:{"content-type":"text/plain"}});
    if(message.subscription?.type==="channel.chat.message") {
      const event=message.event||{};
      const connections=await dbRequest(env,"chatOverlayPrivate/connections");
      const match=Object.entries(connections||{}).find(([,c])=>c.twitch?.accountId===event.broadcaster_user_id);
      if(match) {
        const [uid]=match;
        const projects=await dbRequest(env,"userProjects/"+uid);
        const projectId=projects?Object.keys(projects)[0]:null;
        if(projectId) {
          const fragments=(event.message?.fragments||[]).map(f=>f.text||"").join("");
          const text=fragments||event.message?.text||"";
          const badges=event.badges||[];
          const role=badges.some(b=>b.set_id==="broadcaster")?"owner":badges.some(b=>b.set_id==="moderator")?"moderator":badges.some(b=>b.set_id==="subscriber")?"member":badges.some(b=>b.set_id==="vip")?"vip":"normal";
          const normalized={platform:"Twitch",username:event.chatter_user_name||"Viewer",text,role,createdAt:Date.now(),platformUserId:event.chatter_user_id};
          await dbRequest(env,"publicOverlays/"+projectId+"/messages/"+base64url(crypto.randomUUID()),{method:"PUT",body:JSON.stringify(normalized)});
        }
      }
    }
    return new Response("ok");
  }
  return json({error:"Not found",path:url.pathname},404);
}
export default {async fetch(request,env){try{return await handle(request,env)}catch(error){return json({error:error.message||"Internal server error"},500)}}};

// Git-connected deployment trigger: Cloudflare should publish this Worker from the main branch.
