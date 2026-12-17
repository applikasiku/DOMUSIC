# DO Music PRO — node-youtube-music provider

This is an optional standalone Node.js service. Deploy this directory on a Node host (Node 20+), set `API_BEARER_TOKEN` to a long random secret, then set these Cloudflare Worker variables/secrets:

- `NODE_YTMUSIC_API_URL`: public base URL of this service, without trailing slash
- `NODE_YTMUSIC_API_TOKEN`: the same bearer token

The Worker calls `GET /search?q=...&limit=20` and sends the bearer token in the Authorization header.

## Important licensing note

The upstream repository is archived. Its GitHub repository identifies GPL-3.0, while npm metadata has been reported with a different license declaration. Resolve the license discrepancy and review GPL-3.0 obligations before using this provider in a commercial/proprietary deployment. This service is optional; the main DO Music PRO Worker does not bundle this package.

This service only searches catalog metadata. Playback remains through the YouTube IFrame Player; it does not extract or proxy YouTube audio.
