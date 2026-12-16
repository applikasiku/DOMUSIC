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
 const headers=cors({"content-type":"application/json; charset=utf-8","cache-control":endpoint==="search"&&response.ok?"public, max-age=45":"no-store"});
 return new Response(JSON.stringify(parsed),{status:response.status,headers});
}
export default {async fetch(request,env){const u=new URL(request.url);if(request.method==="OPTIONS")return new Response(null,{status:204,headers:cors()});if(u.pathname==="/api/health")return json({ok:true,app:"DO Music PRO",r2Configured:!!env.DO_MUSIC_AUDIO,youtubeConfigured:!!env.YOUTUBE_API_KEY});if(u.pathname==="/api/tracks"&&(request.method==="GET"||request.method==="HEAD"))return listTracks(env,request);if(u.pathname.startsWith("/api/youtube/")&&request.method==="GET")return youtubeProxy(request,env);if(u.pathname.startsWith("/media/")&&(request.method==="GET"||request.method==="HEAD")){let key;try{key=decodeURIComponent(u.pathname.slice(7));}catch{return new Response("Invalid key",{status:400});}return streamAudio(request,env,key);}return env.ASSETS.fetch(request);}};
