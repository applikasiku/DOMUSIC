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
  return json({error:{message:"Tidak dapat menghubungi Apify.",detail:error?.name==="TimeoutError"?"Actor timeout":"Network error"}},502);
 }
 const raw=await response.text();
 let rows;try{rows=JSON.parse(raw);}catch{rows=[];}
 if(!response.ok){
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

async function youtubeProxy(request,env){
 if(!env.YOUTUBE_API_KEY)return json({error:{message:"Secret YOUTUBE_API_KEY belum dikonfigurasi."}},503);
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
 upstream.searchParams.set("key",env.YOUTUBE_API_KEY);
 let response;
 try{
  response=await fetch(upstream,{headers:{accept:"application/json"},signal:AbortSignal.timeout(12000)});
 }catch(error){
  return json({error:{message:"Tidak dapat menghubungi YouTube API.",detail:error?.name==="TimeoutError"?"Upstream timeout":"Network error"}},502);
 }
 const body=await response.text();
 let parsed;try{parsed=JSON.parse(body);}catch{parsed={error:{message:"Respons YouTube API tidak valid."}};}
 if(!response.ok){
  const reason=parsed?.error?.errors?.[0]?.reason||parsed?.error?.status||"unknown";
  const upstreamMessage=parsed?.error?.message||"YouTube API menolak permintaan.";
  if(response.status===403){
   parsed.error=parsed.error||{};
   parsed.error.message="Akses YouTube Data API ditolak (403). "+upstreamMessage+" Kode: "+reason+". Periksa Google Cloud: YouTube Data API v3 harus aktif, API key valid, dan API restrictions harus mengizinkan YouTube Data API v3. Jika key dibatasi HTTP referrer, lepaskan pembatasan referrer karena permintaan dilakukan dari Cloudflare Worker.";
   parsed.error.diagnostic={httpStatus:403,reason,endpoint};
  }else{
   parsed.error.message=upstreamMessage+" (HTTP "+response.status+", "+reason+").";
   parsed.error.diagnostic={httpStatus:response.status,reason,endpoint};
  }
 }
 const headers=cors({"content-type":"application/json; charset=utf-8","cache-control":endpoint==="search"&&response.ok?"public, max-age=45":"no-store"});
 return new Response(JSON.stringify(parsed),{status:response.status,headers});
}
export default {async fetch(request,env){const u=new URL(request.url);if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors()});if(u.pathname==="/api/health")return json({ok:true,app:"DO Music PRO",r2Configured:!!env.DO_MUSIC_AUDIO,youtubeConfigured:!!env.YOUTUBE_API_KEY,apifyConfigured:!!env.APIFY_TOKEN,ytmusicConfigured:!!(env.YTMUSIC_API_URL&&env.YTMUSIC_API_TOKEN)});if(u.pathname==="/api/tracks"&&(request.method==="GET"||request.method==="HEAD"))return listTracks(env,request);if(u.pathname==="/api/apify/search"&&request.method==="GET")return apifySearch(request,env);if(u.pathname==="/api/youtube/search"&&request.method==="GET"&&env.YTMUSIC_API_URL&&env.YTMUSIC_API_TOKEN)return ytmusicSearch(request,env);if(u.pathname==="/api/youtube/search"&&request.method==="GET"&&env.APIFY_TOKEN)return apifySearch(request,env);if(u.pathname.startsWith("/api/youtube/")&&request.method==="GET")return youtubeProxy(request,env);if(u.pathname.startsWith("/media/")&&(request.method==="GET"||request.method==="HEAD")){let key;try{key=decodeURIComponent(u.pathname.slice(7));}catch{return new Response("Invalid key",{status:400});}return streamAudio(request,env,key);}return env.ASSETS.fetch(request);}};
