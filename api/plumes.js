import { isAuthed, json } from "../lib/auth.js";
// Live proxy to Alaska DEC's public Groundwater Plumes layer (the same one in DEC's Contaminated Sites web map).
const SRC = "https://services.arcgis.com/8MMg7skvEbOESlSM/arcgis/rest/services/Plumes_Non_Edit/FeatureServer/0/query";
const KEEP = ["HazID", "SiteName", "FileNum", "Status", "PrimaryCon", "EffectDate", "SourceDoc", "Notes", "PlumeName", "SourceArea", "MinDepth", "MaxDepth", "Plume_Cat"];
export async function GET(request) {
  if (!(await isAuthed(request))) return json({ error: "Sign in first." }, 401);
  try {
    const p = new URLSearchParams({ where: "1=1", outFields: KEEP.join(","), outSR: "4326", geometryPrecision: "5", resultRecordCount: "2000", f: "geojson" });
    const r = await fetch(SRC + "?" + p, { signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error("DEC " + r.status);
    const g = await r.json();
    const features = (g.features || []).filter((f) => f.geometry).map((f, i) => ({ type: "Feature", id: i + 1, geometry: f.geometry, properties: Object.fromEntries(KEEP.map((k) => [k, f.properties?.[k] ?? null])) }));
    return json({ type: "FeatureCollection", features, fetched: new Date().toISOString() });
  } catch (err) {
    return json({ error: "Couldn't reach Alaska DEC." }, 502);
  }
}
