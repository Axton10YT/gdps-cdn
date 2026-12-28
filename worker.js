const UA = "Mozilla/5.0 (compatible; robtopcdn-proxy/1.0)";
const NG = "https://www.newgrounds.com/";
const AUDIO_HEADERS = { "User-Agent": UA, "Referer": NG };

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const match = url.pathname.match(/^\/(info\/)?(\d+)\/?$/i);
    if (!match) return new Response("Pass a valid numeric song ID.", { status: 400 });

    const id = parseInt(match[2], 10);
    const info = await fetchInfo(id);

    if (match[1]) {
      const size = await fetchSize(info.streamUrl);
      return Response.json(
        { id, ...info, size, cdnUrl: `https://${url.host}/${id}` },
        { headers: { "Access-Control-Allow-Origin": "*" } }
      );
    }

    const audioHeaders = { ...AUDIO_HEADERS };
    const range = request.headers.get("Range");
    if (range) audioHeaders.Range = range;

    const upstream = await fetch(info.streamUrl, { headers: audioHeaders });
    const headers = new Headers(upstream.headers);
    headers.set("Access-Control-Allow-Origin", "*");
    headers.set("Cache-Control", upstream.ok ? "public, max-age=86400" : "no-store");
    if (upstream.ok) headers.set("Content-Type", "audio/mpeg");
    return new Response(upstream.body, { status: upstream.status, headers });
  }
};

async function fetchInfo(id) {
  let data;
  try {
    const res = await fetch(`${NG}audio/load/${id}`, {
      headers: {
        "Accept": "application/json",
        "X-Requested-With": "XMLHttpRequest",
        "Referer": NG,
        "User-Agent": UA
      }
    });
    if (res.ok) data = await res.json();
  } catch {}

  const source = Object.values(data?.sources ?? {})[0];
  const src = source?.src || source || data?.stream;
  return {
    title: data?.name || data?.title || "Unknown",
    artist: data?.artist || data?.author || "Unknown",
    duration: data?.duration || 0,
    streamUrl: typeof src === "string"
      ? src.replace(/^\/\//, "https://")
      : `https://audio.ngfiles.com/${id - id % 1000}/${id}.mp3`
  };
}

// File size in MB as a string like "4.52", or null if it can't be determined.
async function fetchSize(streamUrl) {
  try {
    const res = await fetch(streamUrl, { method: "HEAD", headers: AUDIO_HEADERS });
    const bytes = res.ok ? Number(res.headers.get("Content-Length")) : 0;
    return bytes > 0 ? (bytes / 1024 / 1024).toFixed(2) : null;
  } catch {
    return null;
  }
}
