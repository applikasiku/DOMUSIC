const JSON_HEADERS={"content-type":"application/json; charset=utf-8","cache-control":"no-store"};
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:JSON_HEADERS});}
function cors(extra={}){return {"access-control-allow-origin":"*","access-control-allow-methods":"GET, HEAD, OPTIONS","access-control-allow-headers":"Range, Content-Type","access-control-expose-headers":"Accept-Ranges, Content-Length, Content-Range",...extra};}
async function listTracks(env,request){
 if(!env.DO_MUSIC_AUDIO)return json({tracks:[],warning:"R2 binding DO_MUSIC_AUDIO belum dipasang."});
 const search=(new URL(request.url)).searchParams.get("q")?.toLowerCase()||""; const tracks=[]; let cursor;
 do { const page=await env.DO_MUSIC_AUDIO.list({limit:100,cursor});
  for(const obj of page.objects){if(obj.key.endsWith("/")||obj.key.toLowerCase().endsWith("catalog.json"))continue; const m=obj.customMetadata||{}; const title=m.title||obj.key.split("/").pop().replace(/\.[^.]+$/,'');
   if(search&&!`${title} ${m.artist||""} ${m.genre||""}`.toLowerCase().includes(search))continue;
   tracks.push({key:obj.key,title,artist:m.artist||"DO Music PRO",album:m.album||"Audio Library",genre:m.genre||"Audio MP3",cover:m.cover||"",duration:m.duration||"",description:m.description||"",audioUrl:`/media/${encodeURIComponent(obj.key)}`});
  } cursor=page.truncated?page.cursor:undefined;
 } while(cursor&&tracks.length<500); return json({tracks});
}
async function streamAudio(request,env,key){
 if(!env.DO_MUSIC_AUDIO)return new Response("R2 binding missing",{status:503}); const info=await env.DO_MUSIC_AUDIO.head(key); if(!info)return new Response("Audio not found",{status:404});
 const h=cors({"accept-ranges":"bytes","content-type":info.httpMetadata?.contentType||"audio/mpeg","cache-control":"public, max-age=3600","content-disposition":`inline; filename="${key.split('/').pop().replace(/["\\\r\n]/g,'')}"`});
 if(request.method==="HEAD"){h["content-length"]=String(info.size);return new Response(null,{status:200,headers:h});}
 const range=request.headers.get("range"); if(range){const m=/^bytes=(\d*)-(\d*)$/.exec(range);if(!m)return new Response("Invalid Range",{status:416,headers:h});const start=m[1]?Number(m[1]):Math.max(0,info.size-Number(m[2]));const end=m[2]&&m[1]?Math.min(Number(m[2]),info.size-1):info.size-1;if(start<0||end<start||start>=info.size){h["content-range"]=`bytes */${info.size}`;return new Response(null,{status:416,headers:h});}const len=end-start+1;const obj=await env.DO_MUSIC_AUDIO.get(key,{range:{offset:start,length:len}});h["content-length"]=String(len);h["content-range"]=`bytes ${start}-${end}/${info.size}`;return new Response(obj.body,{status:206,headers:h});}
 const obj=await env.DO_MUSIC_AUDIO.get(key);h["content-length"]=String(info.size);return new Response(obj.body,{status:200,headers:h});
}

function durationToIso(value){
 if(!value)return undefined;
 if(/^PT/i.test(value))return value;
 const parts=String(value).split(":").map(Number);
 if(parts.some(n=>!Number.isFinite(n)))return undefined;
 let seconds=0;
 if(parts.length===3)seconds=parts[0]*3600+parts[1]*60+parts[2];
 else if(parts.length===2)seconds=parts[0]*60+parts[1];
 else seconds=parts[0];
 const h=Math.floor(seconds/3600),m=Math.floor((seconds%3600)/60),sec=seconds%60;
 const iso="PT"+(h?h+"H":"")+(m?m+"M":"")+(sec?sec+"S":""); return iso==="PT"?"PT0S":iso;
}
async function apifySearch(request,env){
 if(!env.APIFY_TOKEN)return json({error:{message:"Secret APIFY_TOKEN belum dikonfigurasi di Cloudflare Worker."}},503);
 const incoming=new URL(request.url);
 const q=(incoming.searchParams.get("q")||"").trim();
 if(!q)return json({error:{message:"Parameter q wajib diisi."}},400);
 if(q.length>120)return json({error:{message:"Kata kunci maksimal 120 karakter."}},400);
 const maxResults=Math.min(50,Math.max(1,Number(incoming.searchParams.get("maxResults")||20)||20));
 const input={q,maxResults,useFilters:true,videoDuration:"medium",regionCode:"ID",order:incoming.searchParams.get("order")||"relevance",safeSearch:"moderate"};
 let response;
 try{
  response=await fetch("https://api.apify.com/v2/actors/grow_media~youtube-search-api/run-sync-get-dataset-items?format=json&clean=true",{
   method:"POST",
   headers:{"authorization":"Bearer "+env.APIFY_TOKEN,"content-type":"application/json","accept":"application/json"},
   body:JSON.stringify(input),
   signal:AbortSignal.timeout(55000)
  });
 }catch(error){
  await recordApiUsage(env,"apify",{ok:false,error:error?.message||"network"});
  return json({error:{message:"Tidak dapat menghubungi Apify.",detail:error?.name==="TimeoutError"?"Actor timeout":"Network error"}},502);
 }
 const raw=await response.text();
 let rows;try{rows=JSON.parse(raw);}catch{rows=[];}
 if(!response.ok){
  await recordApiUsage(env,"apify",{ok:false,error:"HTTP "+response.status});
  const detail=Array.isArray(rows)?null:rows?.error?.message||rows?.message;
  return json({error:{message:detail||"Apify Actor gagal dijalankan.",status:response.status}},response.status===401||response.status===403?502:response.status);
 }
 if(!Array.isArray(rows))rows=Array.isArray(rows?.items)?rows.items:[];
 const items=rows.map((v)=>{
  const url=v.url||"";
  const id=v.id||v.videoId||(url.match(/[?&]v=([^&]+)/)?.[1])||"";
  if(!id)return null;
  const thumb=v.thumbnailUrl||"https://i.ytimg.com/vi/"+id+"/hqdefault.jpg";
  return {id:{kind:"youtube#video",videoId:id},snippet:{title:v.title||"Video YouTube",description:v.text||"",channelTitle:v.channelName||"YouTube",thumbnails:{high:{url:thumb},medium:{url:thumb},default:{url:thumb}}},contentDetails:{duration:durationToIso(v.duration)},statistics:{viewCount:String(v.viewCount||0),likeCount:String(v.likes||0)},url};
 }).filter(Boolean);
 await recordApiUsage(env,"apify",{ok:true});
 return json({kind:"youtube#searchListResponse",items,pageInfo:{totalResults:items.length,resultsPerPage:items.length},source:"apify"},200);
}

async function ytmusicSearch(request,env){
 const base=(env.YTMUSIC_API_URL||"").replace(/\/$/,"");
 if(!base)return null;
 const incoming=new URL(request.url);
 const q=(incoming.searchParams.get("q")||"").trim();
 if(!q)return json({error:{message:"Parameter q wajib diisi."}},400);
 if(q.length>120)return json({error:{message:"Kata kunci maksimal 120 karakter."}},400);
 const limit=Math.min(25,Math.max(1,Number(incoming.searchParams.get("maxResults")||20)||20));
 const cacheUrl=new URL("/__ytmusic-search-cache",incoming.origin);
 cacheUrl.searchParams.set("q",q.toLowerCase());
 cacheUrl.searchParams.set("limit",String(limit));
 const cacheKey=new Request(cacheUrl.toString(),{method:"GET"});
 try{
  const cached=await caches.default.match(cacheKey);
  if(cached)return cached;
 }catch(_){}
 try{
  const upstream=new URL(base+"/search");
  upstream.searchParams.set("q",q);
  upstream.searchParams.set("limit",String(limit));
  const response=await fetch(upstream,{headers:{accept:"application/json","authorization":"Bearer "+(env.YTMUSIC_API_TOKEN||"")},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new Error("ytmusicapi service HTTP "+response.status);
  const data=await response.json();
  if(!Array.isArray(data.items))throw new Error("Format respons ytmusicapi tidak valid.");
  for(const item of data.items){
   const duration=item.contentDetails?.duration;
   if(duration&&!/^PT/i.test(duration))item.contentDetails.duration=durationToIso(duration);
  }
  const result=new Response(JSON.stringify({...data,source:"ytmusicapi"}),{
   status:200,
   headers:{"content-type":"application/json; charset=utf-8","cache-control":"public, max-age=120"}
  });
  try{await caches.default.put(cacheKey,result.clone());}catch(_){}
  return result;
 }catch(error){
  if(env.APIFY_TOKEN)return apifySearch(request,env);
  return json({error:{message:"Layanan pencarian YouTube Music belum tersedia.",detail:error?.message||"Upstream error"}},502);
 }
}


async function isAdminRequest(request,env){
 const auth=request.headers.get("authorization")||"";
 const token=auth.startsWith("Bearer ")?auth.slice(7):"";
 const base=env.SUPABASE_URL||"https://quitfmowoeohlhhajbwx.supabase.co";
 const anon=env.SUPABASE_ANON_KEY||"";
 if(!token||!anon)return false;
 try{
  const userRes=await fetch(base+"/auth/v1/user",{headers:{apikey:anon,authorization:"Bearer "+token}});
  if(!userRes.ok)return false;
  const user=await userRes.json();if(!user?.id)return false;
  const url=new URL(base+"/rest/v1/user_roles");url.searchParams.set("select","role");url.searchParams.set("user_id","eq."+user.id);
  const roleRes=await fetch(url,{headers:{apikey:anon,authorization:"Bearer "+token}});
  if(!roleRes.ok)return false;
  const rows=await roleRes.json();return Array.isArray(rows)&&rows.some(row=>row.role==="admin");
 }catch{return false;}
}
function youtubeKeys(env){
 const keys=[];
 if(env.YOUTUBE_API_KEYS){try{const v=JSON.parse(env.YOUTUBE_API_KEYS);if(Array.isArray(v))keys.push(...v.filter(x=>typeof x==="string"&&x.trim()).map(x=>x.trim()));}catch{keys.push(...String(env.YOUTUBE_API_KEYS).split(/[\r\n,;]+/).map(x=>x.trim()).filter(Boolean));}}
 for(let i=1;i<=10;i++){const v=env["YOUTUBE_API_KEY_"+i];if(v&& !keys.includes(v.trim()))keys.push(v.trim());}
 if(env.YOUTUBE_API_KEY&&!keys.includes(env.YOUTUBE_API_KEY.trim()))keys.push(env.YOUTUBE_API_KEY.trim());
 return keys;
}
function monthKey(){return new Date().toISOString().slice(0,7);}
function quotaDayKey(){const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day;}
async function recordApiUsage(env,provider,{units=0,ok=true,keyAlias=null,error=null,method=null}={}){
 if(!env.API_USAGE_KV)return;
 try{
  const key="usage:"+monthKey();const current=await env.API_USAGE_KV.get(key,"json")||{month:monthKey(),providers:{},keys:{}};
  const p=current.providers[provider]||{calls:0,success:0,errors:0,estimatedUnits:0};
  p.calls++;if(ok)p.success++;else p.errors++;p.estimatedUnits+=units;if(method==="search")p.searchCalls=(p.searchCalls||0)+1;current.providers[provider]=p;
  if(keyAlias){const k=current.keys[keyAlias]||{calls:0,quotaErrors:0,estimatedUnits:0};k.calls++;k.estimatedUnits+=units;if(!ok)k.quotaErrors++;current.keys[keyAlias]=k;}
  await env.API_USAGE_KV.put(key,JSON.stringify(current),{expirationTtl:60*60*24*100});
  const day="usage:day:"+quotaDayKey();
  const daily=await env.API_USAGE_KV.get(day,"json")||{day:day.slice(11),providers:{}};
  const dp=daily.providers[provider]||{calls:0,success:0,errors:0,estimatedUnits:0};
  dp.calls++;if(ok)dp.success++;else dp.errors++;dp.estimatedUnits+=units;if(method==="search")dp.searchCalls=(dp.searchCalls||0)+1;daily.providers[provider]=dp;
  await env.API_USAGE_KV.put(day,JSON.stringify(daily),{expirationTtl:60*60*24*45});
 }catch(_){}
}
async function apiUsageToday(env){
 if(!env.API_USAGE_KV)return {providers:{}};
 try{return await env.API_USAGE_KV.get("usage:day:"+quotaDayKey(),"json")||{providers:{}};}catch{return {providers:{}};}
}
function youtubeUnitCost(endpoint){return 1;}
async function apiUsage(env){
 if(!env.API_USAGE_KV)return {available:false,month:monthKey(),providers:{},keys:{}};
 try{return await env.API_USAGE_KV.get("usage:"+monthKey(),"json")||{available:true,month:monthKey(),providers:{},keys:{}};}
 catch{return {available:false,month:monthKey(),providers:{},keys:{}};}
}
function providerStatus(env,usage,usageToday){
 const keys=youtubeKeys(env);
 return {ok:true,month:monthKey(),providers:[
  {id:"youtube",name:"YouTube Data API v3",configured:keys.length>0,keyCount:keys.length,mode:"official_api",estimatedUnits:usage.providers?.youtube?.estimatedUnits||0,dailyEstimatedUnits:usageToday.providers?.youtube?.estimatedUnits||0,dailySearchCalls:usageToday.providers?.youtube?.searchCalls||0,calls:usage.providers?.youtube?.calls||0,success:usage.providers?.youtube?.success||0,errors:usage.providers?.youtube?.errors||0},
  {id:"apify",name:"Apify YouTube Search",configured:!!env.APIFY_TOKEN,mode:"actor",calls:usage.providers?.apify?.calls||0,success:usage.providers?.apify?.success||0,errors:usage.providers?.apify?.errors||0},
  {id:"node",name:"node-youtube-music",configured:!!(env.NODE_YTMUSIC_API_URL&&env.NODE_YTMUSIC_API_TOKEN),mode:"external_node_service",calls:usage.providers?.node?.calls||0,success:usage.providers?.node?.success||0,errors:usage.providers?.node?.errors||0},
  {id:"ytmusic",name:"ytmusicapi",configured:!!(env.YTMUSIC_API_URL&&env.YTMUSIC_API_TOKEN),mode:"external_python_service",calls:usage.providers?.ytmusic?.calls||0,success:usage.providers?.ytmusic?.success||0,errors:usage.providers?.ytmusic?.errors||0}
 ],usageAvailable:!!env.API_USAGE_KV,keyUsage:usage.keys||{}};
}
async function externalCatalogSearch(provider,request,env){
 const isNode=provider==="node";const base=((isNode?env.NODE_YTMUSIC_API_URL:env.YTMUSIC_API_URL)||"").replace(/\/$/,"");
 const token=isNode?env.NODE_YTMUSIC_API_TOKEN:env.YTMUSIC_API_TOKEN;
 if(!base||!token)return null;
 const incoming=new URL(request.url),q=(incoming.searchParams.get("q")||"").trim();
 if(!q)return json({error:{message:"Parameter q wajib diisi."}},400);
 const limit=Math.min(25,Math.max(1,Number(incoming.searchParams.get("maxResults")||20)||20));
 try{
  const upstream=new URL(base+"/search");upstream.searchParams.set("q",q);upstream.searchParams.set("limit",String(limit));
  const res=await fetch(upstream,{headers:{accept:"application/json","authorization":"Bearer "+token},signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw new Error("HTTP "+res.status);
  const payload=await res.json();const rows=Array.isArray(payload)?payload:(payload.items||[]);
  const items=rows.map(v=>{
   const id=v.id?.videoId||v.youtubeId||v.videoId||v.id;
   if(!id||typeof id!=="string")return null;
   const thumb=v.snippet?.thumbnails?.high?.url||v.thumbnailUrl||v.thumbnail||"https://i.ytimg.com/vi/"+id+"/hqdefault.jpg";
   return {id:{kind:"youtube#video",videoId:id},snippet:{title:v.snippet?.title||v.title||"Video YouTube",description:v.snippet?.description||v.description||"",channelTitle:v.snippet?.channelTitle||v.artist||v.artists?.map(a=>a.name||a).join(", ")||"YouTube Music",thumbnails:{high:{url:thumb},medium:{url:thumb},default:{url:thumb}}},contentDetails:{duration:durationToIso(v.contentDetails?.duration||v.duration)},source:provider};
  }).filter(Boolean);
  await recordApiUsage(env,provider,{ok:true});
  return json({kind:"youtube#searchListResponse",items,pageInfo:{totalResults:items.length,resultsPerPage:items.length},source:provider});
 }catch(error){await recordApiUsage(env,provider,{ok:false,error:error.message});return null;}
}
const FEATURED_CHANNELS=[
 {id:"UCX8fgYn9Lses2DqBqzhXAsw",name:"Channel Official 1"},
 {id:"UCfHQmOQ1Ynej5GZsU83hOSA",name:"Channel Official 2"},
 {handle:"@ShintagisulOfficial",name:"Shintagisul Official"}
];
function featuredKey(){return "featured:channels:v1";}
async function loadFeaturedChannels(env){
 const cacheKey=featuredKey();
 if(env.API_USAGE_KV){const cached=await env.API_USAGE_KV.get(cacheKey,"json").catch(()=>null);if(cached?.items?.length)return {...cached,cached:true};}
 const keys=youtubeKeys(env);if(!keys.length)return {items:[],cached:false,warning:"YouTube API key belum tersedia."};
 let all=[];
 for(const ch of FEATURED_CHANNELS){
  try{
   let channelId=ch.id;
   if(!channelId){
    let found=null;
    for(const key of keys){
     const u=new URL("https://www.googleapis.com/youtube/v3/channels");
     u.searchParams.set("part","snippet,contentDetails");u.searchParams.set("forHandle",ch.handle);u.searchParams.set("key",key);
     const r=await fetch(u);const d=await r.json();if(r.ok&&d.items?.[0]){found=d.items[0];break;}
    }
    if(!found)continue;channelId=found.id;
   }
   let channel=null,uploads=null;
   for(const key of keys){
    const u=new URL("https://www.googleapis.com/youtube/v3/channels");
    u.searchParams.set("part","snippet,contentDetails");u.searchParams.set("id",channelId);u.searchParams.set("key",key);
    const r=await fetch(u);const d=await r.json();if(r.ok&&d.items?.[0]){channel=d.items[0];uploads=channel.contentDetails?.relatedPlaylists?.uploads;break;}
   }
   if(!uploads)continue;
   let page=null;
   for(const key of keys){
    const u=new URL("https://www.googleapis.com/youtube/v3/playlistItems");
    u.searchParams.set("part","snippet,contentDetails");u.searchParams.set("playlistId",uploads);u.searchParams.set("maxResults","50");u.searchParams.set("key",key);
    const r=await fetch(u);const d=await r.json();if(r.ok){page=d;break;}
   }
   if(!page)continue;
   const channelName=channel.snippet?.title||ch.name;
   for(const item of page.items||[]){
    const s=item.snippet||{},videoId=s.resourceId?.videoId;
    if(!videoId||s.title==="Deleted video"||s.title==="Private video")continue;
    all.push({id:videoId,title:s.title,description:s.description||"",artist:channelName,channelTitle:channelName,channelId,channelHandle:ch.handle||"",cover:s.thumbnails?.high?.url||s.thumbnails?.medium?.url||"https://i.ytimg.com/vi/"+videoId+"/hqdefault.jpg",publishedAt:s.publishedAt||"",mood:"Channel Official",source:"featured-channel"});
   }
  }catch(_){}
 }
 const unique=[...new Map(all.map(x=>[x.id,x])).values()];
 const result={items:unique,updatedAt:new Date().toISOString(),cached:false};
 if(unique.length&&env.API_USAGE_KV)await env.API_USAGE_KV.put(cacheKey,JSON.stringify(result),{expirationTtl:60*60*24*30}).catch(()=>{});
 return result;
}
async function featuredChannelResponse(env){
 const data=await loadFeaturedChannels(env);
 return json({kind:"youtube#featuredChannelList",items:data.items,source:data.cached?"featured-cache":"featured-channel",cached:!!data.cached,updatedAt:data.updatedAt||null,warning:data.warning||null});
}
function requestTimeoutMs(request,fallback=12000){const value=Number(request.headers.get("x-do-timeout"));return Number.isFinite(value)?Math.min(60000,Math.max(5000,value)):fallback}
async function loadPublicSetting(env,key){
 let base=env.SUPABASE_URL||"https://quitfmowoeohlhhajbwx.supabase.co";
 if(base.endsWith("/"))base=base.slice(0,-1);
 const anon=env.SUPABASE_ANON_KEY||"";
 if(!anon)return {};
 const cacheKey=new Request("https://do-music-config.invalid/"+encodeURIComponent(key));
 try{const cached=await caches.default.match(cacheKey);if(cached)return await cached.json();}catch(_){}
 try{
  const u=new URL(base+"/rest/v1/site_settings");u.searchParams.set("select","setting_value");u.searchParams.set("setting_key","eq."+key);u.searchParams.set("is_public","eq.true");
  const r=await fetch(u,{headers:{apikey:anon,authorization:"Bearer "+anon,accept:"application/json"},signal:AbortSignal.timeout(5000)});
  if(!r.ok)return {};
  const rows=await r.json(),value=rows?.[0]?.setting_value||{};
  try{await caches.default.put(cacheKey,new Response(JSON.stringify(value),{headers:{"content-type":"application/json","cache-control":"public, max-age=30"}}));}catch(_){}
  return value;
 }catch(_){return {}}
}
async function hybridSearch(request,env){
 const settings=await loadPublicSetting(env,"api");
 const url=new URL(request.url);
 const maxResults=Math.min(50,Math.max(1,Number(settings.maxResults)||20));
 url.searchParams.set("maxResults",String(maxResults));
 const headers=new Headers(request.headers);headers.set("x-do-timeout",String(Math.min(60,Math.max(5,Number(settings.timeoutSeconds)||12))*1000));
 const tunedRequest=new Request(url.toString(),{method:"GET",headers});
 const preferred=["youtube","node","ytmusic","apify"].includes(settings.provider)?settings.provider:"auto";
 const order=preferred==="auto"?["youtube","node","ytmusic","apify"]:[preferred,...(settings.fallback===false?[]:["youtube","node","ytmusic","apify"].filter(x=>x!==preferred))];
 let result=null,data=null,usedProvider=null;
 for(const provider of order){
  if(provider==="youtube")result=await youtubeProxy(tunedRequest,env);
  else if(provider==="node"||provider==="ytmusic")result=await externalCatalogSearch(provider,tunedRequest,env);
  else if(provider==="apify"&&env.APIFY_TOKEN)result=await apifySearch(tunedRequest,env);
  else continue;
  if(!result)continue;
  const payload=await result.clone().json().catch(()=>null);
  if(result.ok&&payload&&!payload.error&&Array.isArray(payload.items)){data=payload;usedProvider=provider;break;}
 }
 const featured=await loadFeaturedChannels(env);
 if(data&&!data.error&&Array.isArray(data.items)){
  const ids=new Set(data.items.map(x=>x.id?.videoId||x.id).filter(Boolean));
  const extras=featured.items.filter(x=>!ids.has(x.id));
  data.items=[...extras.map(x=>({kind:"youtube#searchResult",id:{kind:"youtube#video",videoId:x.id},snippet:{title:x.title,description:x.description,channelTitle:x.channelTitle,channelId:x.channelId,publishedAt:x.publishedAt,thumbnails:{high:{url:x.cover}}},featuredChannel:true})),...data.items];
  data.source=usedProvider+"+featured";
  const ttl=Math.max(0,Math.min(3600,Number(settings.cacheSeconds)||45));
  return new Response(JSON.stringify(data),{status:200,headers:{"content-type":"application/json; charset=utf-8","cache-control":ttl?"public, max-age="+ttl:"no-store"}});
 }
 if(featured.items.length)return json({kind:"youtube#searchListResponse",items:featured.items.map(x=>({kind:"youtube#searchResult",id:{kind:"youtube#video",videoId:x.id},snippet:{title:x.title,description:x.description,channelTitle:x.channelTitle,channelId:x.channelId,publishedAt:x.publishedAt,thumbnails:{high:{url:x.cover}}},featuredChannel:true})),source:"featured-cache",cached:featured.cached});
 return result||json({error:{message:"Semua provider pencarian tidak tersedia."}},503);
}
async function externalCatalogSearch(provider,request,env){
 const isNode=provider==="node";const base=((isNode?env.NODE_YTMUSIC_API_URL:env.YTMUSIC_API_URL)||"").replace(/\/$/,"");
 const token=isNode?env.NODE_YTMUSIC_API_TOKEN:env.YTMUSIC_API_TOKEN;
 if(!base||!token)return null;
 const incoming=new URL(request.url),q=(incoming.searchParams.get("q")||"").trim();
 if(!q)return json({error:{message:"Parameter q wajib diisi."}},400);
 const limit=Math.min(25,Math.max(1,Number(incoming.searchParams.get("maxResults")||20)||20));
 try{
  const upstream=new URL(base+"/search");upstream.searchParams.set("q",q);upstream.searchParams.set("limit",String(limit));
  const res=await fetch(upstream,{headers:{accept:"application/json","authorization":"Bearer "+token},signal:AbortSignal.timeout(requestTimeoutMs(request))});
  if(!res.ok)throw new Error("HTTP "+res.status);
  const payload=await res.json();const rows=Array.isArray(payload)?payload:(payload.items||[]);
  const items=rows.map(v=>{
   const id=v.id?.videoId||v.youtubeId||v.videoId||v.id;
   if(!id||typeof id!=="string")return null;
   const thumb=v.snippet?.thumbnails?.high?.url||v.thumbnailUrl||v.thumbnail||"https://i.ytimg.com/vi/"+id+"/hqdefault.jpg";
   return {id:{kind:"youtube#video",videoId:id},snippet:{title:v.snippet?.title||v.title||"Video YouTube",description:v.snippet?.description||v.description||"",channelTitle:v.snippet?.channelTitle||v.artist||v.artists?.map(a=>a.name||a).join(", ")||"YouTube Music",thumbnails:{high:{url:thumb},medium:{url:thumb},default:{url:thumb}}},contentDetails:{duration:durationToIso(v.contentDetails?.duration||v.duration)},source:provider};
  }).filter(Boolean);
  await recordApiUsage(env,provider,{ok:true});
  return json({kind:"youtube#searchListResponse",items,pageInfo:{totalResults:items.length,resultsPerPage:items.length},source:provider});
 }catch(error){await recordApiUsage(env,provider,{ok:false,error:error.message});return null;}
}
const FEATURED_CHANNELS=[
 {id:"UCX8fgYn9Lses2DqBqzhXAsw",name:"Channel Official 1"},
 {id:"UCfHQmOQ1Ynej5GZsU83hOSA",name:"Channel Official 2"},
 {handle:"@ShintagisulOfficial",name:"Shintagisul Official"}
];
function featuredKey(){return "featured:channels:v1";}
async function loadFeaturedChannels(env){
 const cacheKey=featuredKey();
 if(env.API_USAGE_KV){const cached=await env.API_USAGE_KV.get(cacheKey,"json").catch(()=>null);if(cached?.items?.length)return {...cached,cached:true};}
 const keys=youtubeKeys(env);if(!keys.length)return {items:[],cached:false,warning:"YouTube API key belum tersedia."};
 let all=[];
 for(const ch of FEATURED_CHANNELS){
  try{
   let channelId=ch.id;
   if(!channelId){
    let found=null;
    for(const key of keys){
     const u=new URL("https://www.googleapis.com/youtube/v3/channels");
     u.searchParams.set("part","snippet,contentDetails");u.searchParams.set("forHandle",ch.handle);u.searchParams.set("key",key);
     const r=await fetch(u);const d=await r.json();if(r.ok&&d.items?.[0]){found=d.items[0];break;}
    }
    if(!found)continue;channelId=found.id;
   }
   let channel=null,uploads=null;
   for(const key of keys){
    const u=new URL("https://www.googleapis.com/youtube/v3/channels");
    u.searchParams.set("part","snippet,contentDetails");u.searchParams.set("id",channelId);u.searchParams.set("key",key);
    const r=await fetch(u);const d=await r.json();if(r.ok&&d.items?.[0]){channel=d.items[0];uploads=channel.contentDetails?.relatedPlaylists?.uploads;break;}
   }
   if(!uploads)continue;
   let page=null;
   for(const key of keys){
    const u=new URL("https://www.googleapis.com/youtube/v3/playlistItems");
    u.searchParams.set("part","snippet,contentDetails");u.searchParams.set("playlistId",uploads);u.searchParams.set("maxResults","50");u.searchParams.set("key",key);
    const r=await fetch(u);const d=await r.json();if(r.ok){page=d;break;}
   }
   if(!page)continue;
   const channelName=channel.snippet?.title||ch.name;
   for(const item of page.items||[]){
    const s=item.snippet||{},videoId=s.resourceId?.videoId;
    if(!videoId||s.title==="Deleted video"||s.title==="Private video")continue;
    all.push({id:videoId,title:s.title,description:s.description||"",artist:channelName,channelTitle:channelName,channelId,channelHandle:ch.handle||"",cover:s.thumbnails?.high?.url||s.thumbnails?.medium?.url||"https://i.ytimg.com/vi/"+videoId+"/hqdefault.jpg",publishedAt:s.publishedAt||"",mood:"Channel Official",source:"featured-channel"});
   }
  }catch(_){}
 }
 const unique=[...new Map(all.map(x=>[x.id,x])).values()];
 const result={items:unique,updatedAt:new Date().toISOString(),cached:false};
 if(unique.length&&env.API_USAGE_KV)await env.API_USAGE_KV.put(cacheKey,JSON.stringify(result),{expirationTtl:60*60*24*30}).catch(()=>{});
 return result;
}
async function featuredChannelResponse(env){
 const data=await loadFeaturedChannels(env);
 return json({kind:"youtube#featuredChannelList",items:data.items,source:data.cached?"featured-cache":"featured-channel",cached:!!data.cached,updatedAt:data.updatedAt||null,warning:data.warning||null});
}
function requestTimeoutMs(request,fallback=12000){const value=Number(request.headers.get("x-do-timeout"));return Number.isFinite(value)?Math.min(60000,Math.max(5000,value)):fallback}
async function loadPublicSetting(env,key){
 let base=env.SUPABASE_URL||"https://quitfmowoeohlhhajbwx.supabase.co";
 if(base.endsWith("/"))base=base.slice(0,-1);
 const anon=env.SUPABASE_ANON_KEY||"";
 if(!anon)return {};
 const cacheKey=new Request("https://do-music-config.invalid/"+encodeURIComponent(key));
 try{const cached=await caches.default.match(cacheKey);if(cached)return await cached.json();}catch(_){}
 try{
  const u=new URL(base+"/rest/v1/site_settings");u.searchParams.set("select","setting_value");u.searchParams.set("setting_key","eq."+key);u.searchParams.set("is_public","eq.true");
  const r=await fetch(u,{headers:{apikey:anon,authorization:"Bearer "+anon,accept:"application/json"},signal:AbortSignal.timeout(5000)});
  if(!r.ok)return {};
  const rows=await r.json(),value=rows?.[0]?.setting_value||{};
  try{await caches.default.put(cacheKey,new Response(JSON.stringify(value),{headers:{"content-type":"application/json","cache-control":"public, max-age=30"}}));}catch(_){}
  return value;
 }catch(_){return {}}
}
async function hybridSearch(request,env){
 const settings=await loadPublicSetting(env,"api");
 const url=new URL(request.url);
 const maxResults=Math.min(50,Math.max(1,Number(settings.maxResults)||20));
 url.searchParams.set("maxResults",String(maxResults));
 const headers=new Headers(request.headers);headers.set("x-do-timeout",String(Math.min(60,Math.max(5,Number(settings.timeoutSeconds)||12))*1000));
 const tunedRequest=new Request(url.toString(),{method:"GET",headers});
 const preferred=["youtube","node","ytmusic","apify"].includes(settings.provider)?settings.provider:"auto";
 const order=preferred==="auto"?["youtube","node","ytmusic","apify"]:[preferred,...(settings.fallback===false?[]:["youtube","node","ytmusic","apify"].filter(x=>x!==preferred))];
 let result=null,data=null,usedProvider=null;
 for(const provider of order){
  if(provider==="youtube")result=await youtubeProxy(tunedRequest,env);
  else if(provider==="node"||provider==="ytmusic")result=await externalCatalogSearch(provider,tunedRequest,env);
  else if(provider==="apify"&&env.APIFY_TOKEN)result=await apifySearch(tunedRequest,env);
  else continue;
  if(!result)continue;
  const payload=await result.clone().json().catch(()=>null);
  if(result.ok&&payload&&!payload.error&&Array.isArray(payload.items)){data=payload;usedProvider=provider;break;}
 }
 const featured=await loadFeaturedChannels(env);
 if(data&&!data.error&&Array.isArray(data.items)){
  const ids=new Set(data.items.map(x=>x.id?.videoId||x.id).filter(Boolean));
  const extras=featured.items.filter(x=>!ids.has(x.id));
  data.items=[...extras.map(x=>({kind:"youtube#searchResult",id:{kind:"youtube#video",videoId:x.id},snippet:{title:x.title,description:x.description,channelTitle:x.channelTitle,channelId:x.channelId,publishedAt:x.publishedAt,thumbnails:{high:{url:x.cover}}},featuredChannel:true})),...data.items];
  data.source=usedProvider+"+featured";
  const ttl=Math.max(0,Math.min(3600,Number(settings.cacheSeconds)||45));
  return new Response(JSON.stringify(data),{status:200,headers:{"content-type":"application/json; charset=utf-8","cache-control":ttl?"public, max-age="+ttl:"no-store"}});
 }
 if(featured.items.length)return json({kind:"youtube#searchListResponse",items:featured.items.map(x=>({kind:"youtube#searchResult",id:{kind:"youtube#video",videoId:x.id},snippet:{title:x.title,description:x.description,channelTitle:x.channelTitle,channelId:x.channelId,publishedAt:x.publishedAt,thumbnails:{high:{url:x.cover}}},featuredChannel:true})),source:"featured-cache",cached:featured.cached});
 return result||json({error:{message:"Semua provider pencarian tidak tersedia."}},503);
}
async function youtubeProxy(request,env){
 const keys=youtubeKeys(env);
 if(!keys.length)return json({error:{message:"Belum ada YouTube Data API key. Atur YOUTUBE_API_KEY_1, YOUTUBE_API_KEY_2, dan seterusnya di Cloudflare Worker Secrets."}},503);
 const incoming=new URL(request.url);
 const endpoint=incoming.pathname.replace(/^\/api\/youtube\/?/,"");
 const allowed=new Set(["videos","search","channels","playlistItems"]);
 if(!allowed.has(endpoint))return json({error:{message:"Endpoint YouTube API tidak diizinkan."}},404);
 const upstream=new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
 const allowedParams=new Set(["part","q","type","maxResults","pageToken","order","videoDuration","videoCategoryId","channelId","forHandle","id","playlistId","regionCode","safeSearch"]);
 for(const [key,value] of incoming.searchParams){
  if(allowedParams.has(key))upstream.searchParams.set(key,value);
 }
 if(endpoint==="search"){
  const q=(upstream.searchParams.get("q")||"").trim();
  if(!q)return json({error:{message:"Parameter q wajib diisi."}},400);
  if(q.length>120)return json({error:{message:"Kata kunci maksimal 120 karakter."}},400);
  upstream.searchParams.set("type","video");
  upstream.searchParams.set("maxResults",String(Math.min(25,Math.max(1,Number(upstream.searchParams.get("maxResults")||20)||20))));
  if(!upstream.searchParams.has("part"))upstream.searchParams.set("part","snippet");
 }
 const unitCost=youtubeUnitCost(endpoint);
 let lastResponse=null,lastParsed=null,lastReason="unknown";
 const start=Number(await env.API_USAGE_KV?.get("youtube:key-index")||"0")%keys.length;
 for(let attempt=0;attempt<keys.length;attempt++){
  const index=(start+attempt)%keys.length,keyAlias="slot_"+(index+1);
  const target=new URL(upstream);target.searchParams.set("key",keys[index]);
  let response,parsed;
  try{response=await fetch(target,{headers:{accept:"application/json"},signal:AbortSignal.timeout(12000)});}
  catch(error){await recordApiUsage(env,"youtube",{units:unitCost,ok:false,keyAlias,error:error.message,method:endpoint});continue;}
  const body=await response.text();try{parsed=JSON.parse(body);}catch{parsed={error:{message:"Respons YouTube API tidak valid."}};}
  if(response.ok){
   await recordApiUsage(env,"youtube",{units:unitCost,ok:true,keyAlias,method:endpoint});
   if(env.API_USAGE_KV)await env.API_USAGE_KV.put("youtube:key-index",String(index));
   const headers=cors({"content-type":"application/json; charset=utf-8","cache-control":endpoint==="search"?"public, max-age=45":"no-store"});
   return new Response(JSON.stringify(parsed),{status:200,headers});
  }
  const reason=parsed?.error?.errors?.[0]?.reason||parsed?.error?.status||"unknown";
  lastResponse=response;lastParsed=parsed;lastReason=reason;
  await recordApiUsage(env,"youtube",{units:unitCost,ok:false,keyAlias,error:reason,method:endpoint});
  const canRotate=response.status===403||response.status===429||["quotaExceeded","dailyLimitExceeded","userRateLimitExceeded","keyInvalid","forbidden"].includes(reason);
  if(!canRotate)break;
  if(env.API_USAGE_KV)await env.API_USAGE_KV.put("youtube:key-index",String((index+1)%keys.length));
 }
 const parsed=lastParsed||{error:{message:"Semua YouTube API key gagal atau tidak dapat dijangkau."}};
 const status=lastResponse?.status||502;
 const message=parsed?.error?.message||"YouTube API menolak permintaan.";
 parsed.error=parsed.error||{};
 parsed.error.message="Semua "+keys.length+" konfigurasi YouTube API dicoba. "+message+" Kode: "+lastReason+". Periksa apakah key berasal dari project Google Cloud berbeda dan YouTube Data API v3 aktif.";
 parsed.error.diagnostic={httpStatus:status,reason:lastReason,endpoint,keyCount:keys.length};
 return new Response(JSON.stringify(parsed),{status,headers:cors({"content-type":"application/json; charset=utf-8","cache-control":"no-store"})});
}
export default {async fetch(request,env){const u=new URL(request.url);if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors()});if(u.pathname==="/api/health")return json({ok:true,app:"DO Music PRO",r2Configured:!!env.DO_MUSIC_AUDIO,youtubeConfigured:youtubeKeys(env).length>0,youtubeKeyCount:youtubeKeys(env).length,apifyConfigured:!!env.APIFY_TOKEN,nodeYoutubeMusicConfigured:!!(env.NODE_YTMUSIC_API_URL&&env.NODE_YTMUSIC_API_TOKEN),ytmusicConfigured:!!(env.YTMUSIC_API_URL&&env.YTMUSIC_API_TOKEN)});if(u.pathname==="/api/providers/status"&&request.method==="GET"){if(!(await isAdminRequest(request,env)))return json({error:{message:"Administrator authentication required."}},401);const [usage,today]=await Promise.all([apiUsage(env),apiUsageToday(env)]);return json(providerStatus(env,usage,today));}if(u.pathname==="/api/tracks"&&(request.method==="GET"||request.method==="HEAD"))return listTracks(env,request);if(u.pathname==="/api/apify/search"&&request.method==="GET")return apifySearch(request,env);if(u.pathname==="/api/youtube/search"&&request.method==="GET")return hybridSearch(request,env);if(u.pathname==="/api/channels/featured"&&request.method==="GET")return featuredChannelResponse(env);if(u.pathname.startsWith("/api/youtube/")&&request.method==="GET")return youtubeProxy(request,env);if(u.pathname.startsWith("/media/")&&(request.method==="GET"||request.method==="HEAD")){let key;try{key=decodeURIComponent(u.pathname.slice(7));}catch{return new Response("Invalid key",{status:400});}return streamAudio(request,env,key);}return env.ASSETS.fetch(request);}};
