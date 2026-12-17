import { isAuthed, json } from "../lib/auth.js";
// Live proxy to Alaska DEC's public Contaminated Sites service. Takes either a map box (bbox=west,south,east,north) or a point and distance (lon, lat, km).
const DEC = "https://dec.alaska.gov/arcgis/rest/services/SPAR/Contaminated_Sites/MapServer/1/query";
const KEEP = ["Hazard_ID", "Site_Name", "File_Number", "Status", "Address_1", "Address_2", "City", "Borough", "Site_Report_Link", "Staff", "Phone", "LUST_Site", "ANCSA_Category"];
const PAGE = 2000, MAX_PAGES = 2;
export async function GET(request) {
  if (!(await isAuthed(request))) return json({ error: "Sign in first." }, 401);
  const q = new URL(request.url).searchParams;
  let box;
  if (q.get("bbox")) {
    box = q.get("bbox").split(",").map(Number);
    if (box.length !== 4 || box.some((n) => !isFinite(n))) return json({ error: "Bad map area." }, 400);
  } else {
    const lon = Number(q.get("lon")), lat = Number(q.get("lat")), km = Math.min(Number(q.get("km")) || 15, 150);
    if (!isFinite(lon) || !isFinite(lat)) return json({ error: "Bad location." }, 400);
    const d = km / 111.32, dx = d / Math.cos(lat * Math.PI / 180);
    box = [lon - dx, lat - d, lon + dx, lat + d];
  }
  let [w, s, e, n] = box;
  s = Math.max(s, 50); n = Math.min(n, 72.5);
  if (!(w < e) || !(s < n) || e - w > 16 || n - s > 8 || w < -200 || e > -125) return json({ error: "That area is too large or outside Alaska. Zoom in." }, 400);
  try {
    const features = []; let more = false;
    for (let page = 0; page < MAX_PAGES; page++) {
      const p = new URLSearchParams({ where: "1=1", geometry: [w, s, e, n].join(","), geometryType: "esriGeometryEnvelope", inSR: "4326", spatialRel: "esriSpatialRelIntersects", outFields: KEEP.join(","), outSR: "4326", orderByFields: "OBJECTID", resultOffset: String(page * PAGE), resultRecordCount: String(PAGE), f: "geojson" });
      const r = await fetch(DEC + "?" + p, { signal: AbortSignal.timeout(20000) });
      if (!r.ok) throw new Error("DEC " + r.status);
      const g = await r.json();
      const got = g.features || [];
      for (const f of got) if (f.geometry) features.push({ type: "Feature", geometry: f.geometry, properties: Object.fromEntries(KEEP.map((k) => [k, f.properties?.[k] ?? null])) });
      if (got.length < PAGE) break;
      if (page === MAX_PAGES - 1) more = true;
    }
    return json({ type: "FeatureCollection", features, more, fetched: new Date().toISOString() });
  } catch (err) {
    return json({ error: "Couldn't reach Alaska DEC." }, 502);
  }
}
