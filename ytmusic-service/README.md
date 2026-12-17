# DO Music PRO — YouTube Music Search Service

Python microservice for YouTube Music catalog search using the unofficial `ytmusicapi` library.

## Run locally

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8080
```

Windows PowerShell activation: `.venv\Scripts\Activate.ps1`.

- Health: `GET /health`
- Search: `GET /search?q=rock%20indonesia&limit=20`

## Deploy

Deploy this directory as a separate Python service on a Python-capable host (for example Railway) using this directory as the root directory. The service listens on the platform-provided `PORT`.

After deployment, set the Cloudflare Worker variable `YTMUSIC_API_URL` to the service's base URL, for example `https://your-service.example` (no trailing slash).

No Google cookies, account login, or private credentials are required for public catalog search. This is an unofficial integration and is subject to YouTube Music availability, rate limits, and upstream changes. It provides search metadata/video IDs only; playback remains in the YouTube IFrame player.
