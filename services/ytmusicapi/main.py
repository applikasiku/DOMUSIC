import hmac
import os
from fastapi import FastAPI, Header, HTTPException, Query
from ytmusicapi import YTMusic

app = FastAPI(title="DO Music PRO ytmusicapi provider")
api_token = os.environ.get("API_BEARER_TOKEN", "")

def check_auth(header: str | None) -> None:
    supplied = header[7:] if header and header.startswith("Bearer ") else ""
    if not api_token or not hmac.compare_digest(supplied, api_token):
        raise HTTPException(status_code=401, detail="Unauthorized")

@app.get("/health")
def health():
    return {"ok": True, "provider": "ytmusicapi"}

@app.get("/search")
def search(q: str = Query(min_length=1, max_length=120), limit: int = Query(default=20, ge=1, le=25), authorization: str | None = Header(default=None)):
    check_auth(authorization)
    try:
        rows = YTMusic().search(q, filter="songs", limit=limit)
        items = []
        for row in rows:
            video_id = row.get("videoId")
            if not video_id:
                continue
            thumbnails = row.get("thumbnails") or []
            artists = row.get("artists") or []
            items.append({
                "youtubeId": video_id,
                "title": row.get("title") or "YouTube Music",
                "artist": ", ".join(a.get("name", "") for a in artists if a.get("name")),
                "thumbnailUrl": thumbnails[-1].get("url", "") if thumbnails else "",
                "duration": row.get("duration")
            })
        return {"items": items, "source": "ytmusicapi"}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"ytmusicapi provider failed: {type(exc).__name__}") from exc
