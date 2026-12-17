import express from "express";
import { timingSafeEqual } from "node:crypto";
import { searchMusics } from "node-youtube-music";

const app = express();
const port = Number(process.env.PORT || 3000);
const token = process.env.API_BEARER_TOKEN || "";

function authorized(value = "") {
  const supplied = value.startsWith("Bearer ") ? value.slice(7) : "";
  if (!token || supplied.length !== token.length) return false;
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(token));
}
app.get("/health", (_req, res) => res.json({ ok: true, provider: "node-youtube-music" }));
app.get("/search", async (req, res) => {
  if (!authorized(req.headers.authorization || "")) return res.status(401).json({ error: "Unauthorized" });
  const q = String(req.query.q || "").trim();
  const limit = Math.min(25, Math.max(1, Number(req.query.limit || 20)));
  if (!q) return res.status(400).json({ error: "q is required" });
  try {
    const rows = await searchMusics(q);
    const items = (rows || []).slice(0, limit).map((song) => ({
      youtubeId: song.youtubeId,
      title: song.title || "YouTube Music",
      artist: song.artist || "",
      thumbnailUrl: song.thumbnailUrl || "",
      duration: song.duration || null
    })).filter((song) => song.youtubeId);
    return res.json({ items, source: "node-youtube-music" });
  } catch (error) {
    return res.status(502).json({ error: "YouTube Music provider failed", detail: error?.message || "upstream error" });
  }
});
app.listen(port, () => console.log("node-youtube-music provider listening on", port));
