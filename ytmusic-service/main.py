import os
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from ytmusicapi import YTMusic

app = FastAPI(title="DO Music PRO YouTube Music Search API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["GET"],
    allow_headers=["*"],
)

ytmusic = YTMusic()


@app.get("/health")
def health():
    return {"ok": True, "service": "DO Music PRO ytmusicapi"}


@app.get("/search")
def search_music(q: str = Query(min_length=1, max_length=120), limit: int = Query(default=20, ge=1, le=25)):
    query = q.strip()
    if not query:
        raise HTTPException(status_code=400, detail="Parameter q wajib diisi.")
    try:
        results = ytmusic.search(query, filter="songs", limit=limit)
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Pencarian YouTube Music gagal.") from exc

    items = []
    for item in results:
        video_id = item.get("videoId")
        if not video_id:
            continue
        artists = item.get("artists") or []
        artist = ", ".join(a.get("name", "") for a in artists if a.get("name")) or "YouTube Music"
        thumbnails = item.get("thumbnails") or []
        thumbnail = thumbnails[-1].get("url") if thumbnails else f"https://i.ytimg.com/vi/{video_id}/hqdefault.jpg"
        items.append({
            "id": {"kind": "youtube#video", "videoId": video_id},
            "snippet": {
                "title": item.get("title") or "Video YouTube",
                "description": "",
                "channelTitle": artist,
                "thumbnails": {
                    "high": {"url": thumbnail},
                    "medium": {"url": thumbnail},
                    "default": {"url": thumbnail}
                }
            },
            "contentDetails": {"duration": item.get("duration") or ""}
        })
    return {
        "kind": "youtube#searchListResponse",
        "items": items,
        "pageInfo": {"totalResults": len(items), "resultsPerPage": len(items)},
        "source": "ytmusicapi"
    }
