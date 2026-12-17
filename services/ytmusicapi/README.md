# DO Music PRO — ytmusicapi provider

Deploy this directory on a Python 3.10+ host. Set `API_BEARER_TOKEN` to a long random secret.

Start command:

```bash
uvicorn main:app --host 0.0.0.0 --port $PORT
```

Then set Cloudflare Worker variables/secrets:

- `YTMUSIC_API_URL`: public base URL of this service, without trailing slash
- `YTMUSIC_API_TOKEN`: same bearer token

The Worker calls `GET /search?q=...&limit=20` with Authorization: Bearer. Search results are metadata only. Playback stays with YouTube IFrame Player; this service does not extract audio.
