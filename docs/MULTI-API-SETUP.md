# DO Music PRO — Multi API setup

## Cloudflare Worker `domusic`

Deploy the current `main` branch with the repository's `wrangler.toml`. It creates the `API_USAGE_KV` binding for daily/monthly usage estimates.

In Worker Settings → Variables and Secrets, add the following **secrets** (do not put values in the admin page or Git):

| Secret | Purpose |
|---|---|
| `YOUTUBE_API_KEY_1` | First YouTube Data API v3 key |
| `YOUTUBE_API_KEY_2` | Second key |
| `YOUTUBE_API_KEY_3` ... `YOUTUBE_API_KEY_10` | Optional additional keys |
| `APIFY_TOKEN` | Apify Actor token (existing integration) |
| `NODE_YTMUSIC_API_TOKEN` | Bearer token for the separate Node provider, after deployment |
| `YTMUSIC_API_TOKEN` | Bearer token for the separate Python provider, after deployment |

The legacy secret `YOUTUBE_API_KEY` remains supported. Numbered keys are attempted in rotation when YouTube reports a quota/permission failure. Never commit keys to GitHub or store them in Supabase.

Add these **plain-text variables** only after deploying the corresponding services:

| Variable | Value |
|---|---|
| `NODE_YTMUSIC_API_URL` | Node provider base URL, without trailing slash |
| `YTMUSIC_API_URL` | Python provider base URL, without trailing slash |

The admin page's Multi API Manager reads provider status only after verifying the current Supabase user session and `user_roles.role = admin`. It never returns API key values.

## YouTube quota notes

Google's current quota documentation separates `search.list` into its own default bucket of 100 calls/day; each call costs 1 unit. Other list/read methods such as `videos.list`, `channels.list`, and `playlistItems.list` generally cost 1 unit each in the shared daily bucket. The dashboard counts requests observed by this Worker; it is an estimate, not Google's authoritative quota meter.

Multiple keys from the **same Google Cloud project share that project's quota**. Do not use extra projects/keys to evade YouTube limits. Request additional quota through Google's quota/compliance process for a legitimate use case.

## Provider order

1. YouTube Data API v3 (tries configured keys)
2. node-youtube-music (if its separate Node service URL/token are configured)
3. ytmusicapi (if its separate Python service URL/token are configured)
4. Apify YouTube Search

The node and ytmusicapi provider services are in `services/`. Deploy them separately and set their URL/token values on the Worker. Search providers return metadata only; playback remains the YouTube IFrame Player.

## Important

The `node-youtube-music` upstream repository is archived and its repository license information conflicts with npm package metadata. Resolve the license before using that optional provider in a commercial/proprietary deployment.
