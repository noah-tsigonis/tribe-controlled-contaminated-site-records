import { isAuthed, json } from "../lib/auth.js";
// Community names and locations, read live from the "Populated Places" layer inside Alaska DEC's public Contaminated Sites web map.
const SRC = "https://www.arcgis.com/sharing/rest/content/items/315240bfbaf84aa0b8272ad1cef3cad3/data?f=json";
let memo = null;
export async function GET(request) {
  if (!(await isAuthed(request))) return json({ error: "Sign in first." }, 401);
  try {
    if (!memo) {
      const r = await fetch(SRC, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error("map " + r.status);
      const d = await r.json();
      const layer = (d.operationalLayers || []).find((l) => l.title === "Populated Places");
      const feats = layer.featureCollection.layers[0].featureSet.features;
      const R = 6378137, out = [];
      for (const f of feats) {
        const name = f.attributes?.NAME, x = f.geometry?.x, y = f.geometry?.y;
        if (typeof name !== "string" || !isFinite(x) || !isFinite(y)) continue;
        let lon = (x / R) * 180 / Math.PI; if (lon > 0) lon -= 360;
        const lat = (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180 / Math.PI;
        out.push([name.slice(0, 80), Number(lon.toFixed(4)), Number(lat.toFixed(4))]);
      }
      if (out.length < 50) throw new Error("short list");
      out.sort((a, b) => a[0].localeCompare(b[0]));
      memo = out;
    }
    return json({ communities: memo });
  } catch (err) {
    return json({ error: "Couldn't load the community list." }, 502);
  }
}
