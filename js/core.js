let COMMUNITIES = [["Birch Creek", -145.8268, 66.2683], ["Evansville", -151.5106, 66.9223]];
const DEMO_PASS = "demo-passphrase";
const MIN_LOAD_ZOOM = 7.5;
const STATUS_COLOR = { "Active": "#b3372a", "Cleanup Complete - Institutional Controls": "#b07a00", "Informational - Institutional Controls": "#b07a00", "Cleanup Complete": "#2f7d52", "Informational": "#7a8691" };
const PLUME = { petroleum_contaminant: ["Petroleum", "#fd7f6f"], chlorinated_solvent: ["Chlorinated solvents", "#7eb0d5"], pfas_compounds: ["PFAS", "#b2e061"], metals: ["Metals", "#ffb55a"], other: ["Other", "#bd7ebe"] };
const ROLE_TEXT = {
  admin: "Admin preview: add and edit entries, approve them for the public record, delete, set the record area, and manage backups.",
  editor: "Editor preview: add and edit entries and ask for approval. Editors can't publish, delete, or manage backups.",
  viewer: "Viewer preview: state data and the approved public record only. Viewers can't see private entries or add anything."
};
const $ = (id) => document.getElementById(id);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const PLACES = {};
function indexPlaces() { COMMUNITIES.forEach(([n, lon, lat]) => { PLACES[slug(n)] = { name: n, center: [lon, lat] }; }); }
indexPlaces();
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
{ const c = store.get("trc-communities", null); if (Array.isArray(c) && c.length > 50) { COMMUNITIES = c; indexPlaces(); } }
const startView = store.get("trc-start", null);
const savedRole = store.get("trc-role", "admin");
const state = {
  ws: startView && PLACES[startView.ws] ? startView.ws : "evansville",
  role: ROLE_TEXT[savedRole] ? savedRole : "admin",
  cache: new Map(), plumes: null, plumesLoading: false, more: false, source: "Loading live data from Alaska DEC...",
  notes: [], published: [], key: null, salt: null, vault: null, localMode: false,
  adding: false, editing: null, pending: null, unlockWait: null
};
const canEdit = () => state.role !== "viewer";
const isAdmin = () => state.role === "admin";
const MI = 0.621371, RADII_MI = [3, 5, 10, 15, 25, 40, 60];
const miles = (kmVal) => (kmVal * MI).toFixed(1) + " mi";
// The record area is saved in miles (older saves used km). "radius" is the same distance in km, for the math and the request to DEC.
function area() { const p = PLACES[state.ws]; const o = store.get("trc-area-" + state.ws, null) || {}; const want = Number(o.radiusMi) || (Number(o.radius) ? Number(o.radius) * MI : 10); const mi = RADII_MI.reduce((best, r) => (Math.abs(r - want) < Math.abs(best - want) ? r : best), RADII_MI[0]); return { name: p.name, center: Array.isArray(o.center) ? o.center : p.center, moved: Array.isArray(o.center), radiusMi: mi, radius: mi / MI }; }
function setArea(patch) { const o = store.get("trc-area-" + state.ws, null) || {}; store.set("trc-area-" + state.ws, Object.assign(o, patch)); }

function toast(m) { const t = $("toast"); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 3000); }
function km(a, b) { const R = 6371, r = Math.PI / 180; const dLat = (b[1] - a[1]) * r, dLon = (b[0] - a[0]) * r; const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }
function esc(s) { return String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
function circle(center, radiusKm) { const pts = [], n = 64; for (let i = 0; i <= n; i++) { const a = (i / n) * 2 * Math.PI; const dy = radiusKm / 111.32 * Math.sin(a); const dx = radiusKm / (111.32 * Math.cos(center[1] * Math.PI / 180)) * Math.cos(a); pts.push([center[0] + dx, center[1] + dy]); } return { type: "Feature", geometry: { type: "Polygon", coordinates: [pts] } }; }
function statusLabel(s) { return { "Active": "Active cleanup", "Cleanup Complete": "Cleanup complete", "Cleanup Complete - Institutional Controls": "Closed, with land-use limits", "Informational - Institutional Controls": "Informational, with land-use limits", "Informational": "Informational" }[s] || s || "Unknown"; }
// Each status has its own shape as well as its own color, so the map still reads in black and white or for color-blind users.
const STATUS_SHAPE = { "Active": "tri", "Cleanup Complete - Institutional Controls": "sq", "Informational - Institutional Controls": "sq", "Cleanup Complete": "circ", "Informational": "dia" };
const SHAPE_SVG = { tri: '<path d="M7 1 13 12H1Z"/>', sq: '<rect x="2" y="2" width="10" height="10"/>', circ: '<circle cx="7" cy="7" r="5.5"/>', dia: '<path d="M7 1 13 7 7 13 1 7Z"/>' };
function statusMark(s) { return '<svg class="mark" viewBox="0 0 14 14" width="14" height="14" aria-hidden="true" fill="' + (STATUS_COLOR[s] || STATUS_COLOR.Informational) + '">' + SHAPE_SVG[STATUS_SHAPE[s] || "dia"] + "</svg>"; }
function shapeIcon(kind, color) {
  const S = 44, c = document.createElement("canvas"); c.width = c.height = S; const x = c.getContext("2d");
  x.fillStyle = color; x.strokeStyle = "#ffffff"; x.lineWidth = 5; x.lineJoin = "round"; x.beginPath();
  if (kind === "tri") { x.moveTo(22, 5); x.lineTo(40, 37); x.lineTo(4, 37); x.closePath(); }
  else if (kind === "sq") x.rect(7, 7, 30, 30);
  else if (kind === "dia") { x.moveTo(22, 4); x.lineTo(40, 22); x.lineTo(22, 40); x.lineTo(4, 22); x.closePath(); }
  else x.arc(22, 22, 15, 0, 2 * Math.PI);
  x.stroke(); x.fill(); return x.getImageData(0, 0, S, S);
}
function hasControls(s) { return /Institutional Controls/.test(s || ""); }
function order(s) { return { "Active": 0, "Cleanup Complete - Institutional Controls": 1, "Informational - Institutional Controls": 2, "Cleanup Complete": 3 }[s] ?? 4; }
function download(name, text, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }
async function api(path, opts) { const r = await fetch(path, opts); if (r.status === 401) { location.href = "/login.html"; throw new Error("signed out"); } return r; }

/* ---------- map ---------- */
const raster = (tiles, attribution, maxzoom, minzoom) => ({ type: "raster", tiles: [tiles], tileSize: 256, maxzoom, minzoom: minzoom || 0, attribution });
const SRC = {
  s2: raster("https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg", '<a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless - https://s2maps.eu</a> by <a href="https://eox.at" target="_blank" rel="noopener">EOX IT Services GmbH</a> (Contains modified Copernicus Sentinel data 2016 &amp; 2017), CC BY 4.0', 14),
  usgs: raster("https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}", "Imagery: USDA, USGS The National Map", 16),
  dcraArea: raster("https://maps.commerce.alaska.gov/server/rest/services/Imagery/Community_Profile_Area_Imagery_WM/MapServer/tile/{z}/{y}/{x}", "Community imagery: State of Alaska DCCED/DCRA", 19, 9),
  dcra: raster("https://maps.commerce.alaska.gov/server/rest/services/Imagery/Community_Profile_Community_Imagery_WM/MapServer/tile/{z}/{y}/{x}", "Community imagery: State of Alaska DCCED/DCRA", 20, 11)
};
const rasterStyle = (ids) => ({ version: 8, glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf", sources: Object.fromEntries(ids.map((i) => [i, SRC[i]])), layers: ids.map((i) => ({ id: i, type: "raster", source: i })) });
const STYLES = {
  streets: "https://tiles.openfreemap.org/styles/liberty",
  usgs: rasterStyle(["usgs"]),
  s2: rasterStyle(["s2"]),
  dcra: rasterStyle(["s2", "dcraArea", "dcra"])
};
const savedBase = store.get("trc-basemap", "streets");
const a0 = area();
const map = new maplibregl.Map({ container: "map", style: STYLES[savedBase] || STYLES.streets, center: startView && PLACES[startView.ws] ? startView.center : a0.center, zoom: startView && PLACES[startView.ws] ? startView.zoom : 10, attributionControl: { compact: true }, cooperativeGestures: window.matchMedia("(pointer: coarse)").matches });
map.addControl(new maplibregl.NavigationControl(), "top-left");
map.addControl(new maplibregl.ScaleControl({ unit: "imperial" }), "bottom-left");

function sitesGeo() { return { type: "FeatureCollection", features: Array.from(state.cache.values()) }; }
function visibleNotes() { return (canEdit() && state.key) ? state.notes : state.published; }
const isSite = (n) => !n.siteId && !n.parentId; // a place the tribe added; anything else is a note sitting on a state site or on one of these places
function childNotes(id) { return visibleNotes().filter((n) => n.parentId === id); }
function notesGeo() { return { type: "FeatureCollection", features: visibleNotes().filter(isSite).map((n) => ({ type: "Feature", geometry: { type: "Point", coordinates: n.coords }, properties: { id: n.id, st: n.status || "public", cs: n.cstatus || "" } })) }; }
function vis(id) { return $(id).checked ? "visible" : "none"; }
function addLayers() {
  if (map.getSource("radius")) return;
  const a = area();
  map.addSource("radius", { type: "geojson", data: circle(a.center, a.radius) });
  map.addLayer({ id: "radius-fill", type: "fill", source: "radius", paint: { "fill-color": "#23577d", "fill-opacity": 0.04 } });
  map.addLayer({ id: "radius-line", type: "line", source: "radius", paint: { "line-color": "#23577d", "line-width": 1.5, "line-dasharray": [2, 2] } });
  map.addSource("plumes", { type: "geojson", data: state.plumes || { type: "FeatureCollection", features: [] } });
  const pc = ["match", ["get", "Plume_Cat"]]; Object.keys(PLUME).forEach((k) => pc.push(k, PLUME[k][1])); pc.push(PLUME.other[1]);
  map.addLayer({ id: "plumes-fill", type: "fill", source: "plumes", paint: { "fill-color": pc, "fill-opacity": 0.45 } });
  map.addLayer({ id: "plumes-line", type: "line", source: "plumes", paint: { "line-color": pc, "line-width": 2 } });
  map.addSource("sites", { type: "geojson", data: sitesGeo() });
  [["tri", "Active"], ["sq", "Cleanup Complete - Institutional Controls"], ["circ", "Cleanup Complete"], ["dia", "Informational"]].forEach(([k, st]) => { if (!map.hasImage("st-" + k)) map.addImage("st-" + k, shapeIcon(k, STATUS_COLOR[st]), { pixelRatio: 2 }); });
  const icon = ["match", ["get", "Status"]]; Object.keys(STATUS_SHAPE).forEach((k) => icon.push(k, "st-" + STATUS_SHAPE[k])); icon.push("st-dia");
  map.addLayer({ id: "sites", type: "symbol", source: "sites", layout: { "icon-image": icon, "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-size": ["interpolate", ["linear"], ["zoom"], 7, 0.6, 11, 1] } });
  map.addSource("notes", { type: "geojson", data: notesGeo() });
  // A place the tribe added gets a purple ring. Inside the ring is the same status shape a state site would have, or a solid purple dot if no status is set.
  map.addLayer({ id: "notes", type: "circle", source: "notes", paint: { "circle-radius": 12, "circle-color": ["case", ["==", ["get", "cs"], ""], "#6b3fa0", "#ffffff"], "circle-stroke-width": 3.5, "circle-stroke-color": "#6b3fa0" } });
  const tIcon = ["match", ["get", "cs"]]; Object.keys(STATUS_SHAPE).forEach((k) => tIcon.push(k, "st-" + STATUS_SHAPE[k])); tIcon.push("st-dia");
  map.addLayer({ id: "notes-mark", type: "symbol", source: "notes", filter: ["!=", ["get", "cs"], ""], layout: { "icon-image": tIcon, "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-size": 0.8 } });
  applyLayerVis();
}
function applyLayerVis() {
  if (!map.getLayer("sites")) return;
  map.setLayoutProperty("sites", "visibility", vis("ly-sites"));
  ["plumes-fill", "plumes-line"].forEach((l) => map.setLayoutProperty(l, "visibility", vis("ly-plumes")));
  ["notes", "notes-mark"].forEach((l) => map.setLayoutProperty(l, "visibility", vis("ly-tribal")));
  ["radius-fill", "radius-line"].forEach((l) => map.setLayoutProperty(l, "visibility", vis("ly-area")));
  $("plume-legend").hidden = !$("ly-plumes").checked;
}
["ly-sites", "ly-plumes", "ly-tribal", "ly-area"].forEach((id) => $(id).addEventListener("change", () => { applyLayerVis(); if (id === "ly-plumes" && $(id).checked) loadPlumes(); }));
map.on("load", addLayers);
map.on("style.load", addLayers);
map.on("styledata", () => { if (map.isStyleLoaded()) addLayers(); });
function ensureLayers(tries) { if (map.getSource("radius")) return; if (map.isStyleLoaded()) { addLayers(); return; } if (tries > 0) setTimeout(() => ensureLayers(tries - 1), 250); }
map.on("click", "sites", (e) => { if (state.adding) return; selectSite(Number(e.features[0].properties.Hazard_ID), true); });
map.on("click", "notes", (e) => { if (state.adding) return; showPlace(e.features[0].properties.id, true); });
map.on("click", "plumes-fill", (e) => { if (state.adding) return; if (map.queryRenderedFeatures(e.point, { layers: ["sites", "notes"] }).length) return; showPlume(e.features[0].properties, true); });
["sites", "notes", "plumes-fill"].forEach((l) => { map.on("mouseenter", l, () => map.getCanvas().style.cursor = "pointer"); map.on("mouseleave", l, () => map.getCanvas().style.cursor = ""); });
map.on("click", (e) => { if (!state.adding) return; stopAdding(); showNoteForm(null, [e.lngLat.lng, e.lngLat.lat]); });
if (STYLES[savedBase]) $("basemap").value = savedBase;
$("basemap").addEventListener("change", (e) => { store.set("trc-basemap", e.target.value); map.setStyle(STYLES[e.target.value]); setTimeout(() => ensureLayers(60), 250); });

function refreshMap() {
  const a = area();
  if (map.getSource("radius")) map.getSource("radius").setData(circle(a.center, a.radius));
  if (map.getSource("sites")) map.getSource("sites").setData(sitesGeo());
  if (map.getSource("notes")) map.getSource("notes").setData(notesGeo());
  if (map.getSource("plumes") && state.plumes) map.getSource("plumes").setData(state.plumes);
}
function fitArea() { const a = area(); const d = a.radius / 111.32; const dx = d / Math.cos(a.center[1] * Math.PI / 180); map.fitBounds([[a.center[0] - dx, a.center[1] - d], [a.center[0] + dx, a.center[1] + d]], { padding: 40, duration: 700 }); }

/* ---------- live state data ---------- */
function merge(features) { features.forEach((f) => { if (f.geometry && f.properties && f.properties.Hazard_ID != null) state.cache.set(Number(f.properties.Hazard_ID), f); }); }
function setStatus(msg) { const c = $("map-status"); c.textContent = msg || ""; c.hidden = !msg; }
let viewSeq = 0, viewTimer = null;
async function loadView() {
  renderSites();
  if (map.getZoom() < MIN_LOAD_ZOOM) { setStatus("Zoom in to load state sites for this area"); return; }
  const b = map.getBounds(); const seq = ++viewSeq; setStatus("Loading state sites...");
  try {
    const r = await api("/api/sites?bbox=" + [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()].map((n) => n.toFixed(4)).join(","));
    const g = await r.json(); if (!r.ok || !g.features) throw new Error();
    merge(g.features); state.source = "Live from Alaska DEC, " + new Date(g.fetched).toLocaleString() + ".";
    if (seq === viewSeq) setStatus(g.more ? "This area has more sites than can load at once. Zoom in to see them all." : "");
    refreshMap(); renderSites(); renderRecord();
  } catch (e) { if (seq === viewSeq) { setStatus("Couldn't reach Alaska DEC. Move the map to try again."); state.source = "Couldn't reach Alaska DEC just now."; renderSites(); } }
}
map.on("moveend", () => { clearTimeout(viewTimer); viewTimer = setTimeout(loadView, 450); });
async function loadArea() {
  const a = area();
  try {
    const r = await api("/api/sites?" + new URLSearchParams({ lon: a.center[0], lat: a.center[1], km: a.radius }));
    const g = await r.json(); if (!r.ok || !g.features) throw new Error();
    merge(g.features); state.source = "Live from Alaska DEC, " + new Date(g.fetched).toLocaleString() + ".";
    refreshMap(); renderSites(); renderRecord();
  } catch (e) { $("record-preview").innerHTML = '<p class="muted">Could not reach Alaska DEC for the record area. Change the radius or reload to try again.</p>'; }
}
async function loadPlumes() {
  if (state.plumes || state.plumesLoading) return; state.plumesLoading = true;
  try { const r = await api("/api/plumes"); const g = await r.json(); if (!r.ok || !g.features) throw new Error(); state.plumes = g; refreshMap(); }
  catch (e) { toast("Couldn't load groundwater plumes right now."); }
  state.plumesLoading = false;
}

// One list for everything: places the tribe added come first (each with its notes), then the state sites in the map view.
// The search box and the filter buttons narrow it.
const listState = { q: "", f: "all" };
function renderSites() {
  const b = map.getBounds(); const c = area().center; const q = listState.q.trim().toLowerCase();
  const staff = canEdit() && !!state.key; const match = (name) => !q || String(name).toLowerCase().includes(q);
  const sites = Array.from(state.cache.values()).filter((f) => b.contains(f.geometry.coordinates))
    .sort((x, y) => order(x.properties.Status) - order(y.properties.Status) || String(x.properties.Site_Name).localeCompare(String(y.properties.Site_Name)));
  const places = visibleNotes().filter(isSite); const waiting = staff && isAdmin() ? state.notes.filter((n) => n.status === "review") : [];
  const chips = [["all", "All", sites.length + places.length], ["state", "State sites", sites.length], ["tribal", "Added by the tribe", places.length]];
  if (waiting.length) chips.push(["review", "Waiting for approval", waiting.length]);
  if (!chips.some((x) => x[0] === listState.f)) listState.f = "all";
  const f = listState.f;
  $("list-filters").innerHTML = chips.map(([k, t, n]) => '<button type="button" class="fchip" data-f="' + k + '" aria-pressed="' + (f === k) + '">' + t + " (" + n + ")</button>").join("");
  const ul = $("site-list"); ul.innerHTML = ""; let shown = 0; const ok = (n) => isAdmin() && staff && n.status === "review";
  if (f === "review") waiting.filter((n) => match(n.title)).forEach((n) => { ul.appendChild(noteItem(n, true)); shown++; });
  if (f === "all" || f === "tribal") places.filter((n) => match(n.title)).forEach((s) => { ul.appendChild(noteItem(s, ok(s))); shown++; childNotes(s.id).forEach((k) => ul.appendChild(noteItem(k, ok(k)))); });
  if (f === "all" || f === "state") {
    const list = sites.filter((x) => match(x.properties.Site_Name)); shown += list.length;
    list.slice(0, 150).forEach((x) => {
      const p = x.properties; const li = document.createElement("li"); const btn = document.createElement("button"); btn.type = "button"; btn.className = "item"; const ln = linkedNotes(p.Hazard_ID).length;
      btn.innerHTML = '<span class="nm">' + esc(p.Site_Name) + '</span><span class="st">' + statusMark(p.Status) + esc(statusLabel(p.Status)) + ", " + miles(km(c, x.geometry.coordinates)) + " from " + esc(area().name) + (ln ? ", " + ln + " tribal note" + (ln === 1 ? "" : "s") : "") + "</span>";
      btn.addEventListener("click", () => { const narrow = window.innerWidth <= 860; selectSite(p.Hazard_ID, narrow); if (narrow) { $("mapwrap").scrollIntoView({ behavior: "smooth" }); popupFromDetail(x.geometry.coordinates.slice(0, 2)); } }); li.appendChild(btn); ul.appendChild(li);
    });
    if (list.length > 150) { const li = document.createElement("li"); li.className = "muted"; li.textContent = "Showing the first 150 state sites. Zoom in or search to narrow the list."; ul.appendChild(li); }
  }
  if (!shown) ul.innerHTML = '<li class="muted">' + (q ? "Nothing matches that search." : map.getZoom() < MIN_LOAD_ZOOM && f !== "tribal" ? "Zoom in to see state sites." : "Nothing to show here.") + "</li>";
  $("sites-title").textContent = q ? shown + " match" + (shown === 1 ? "" : "es") + " for your search." : "Tap a site to see its details. State sites listed are the ones in the map view.";
  $("data-src").textContent = state.source;
}
$("site-search").addEventListener("input", (e) => { listState.q = e.target.value; renderSites(); });
$("list-filters").addEventListener("click", (e) => { const k = e.target.dataset ? e.target.dataset.f : null; if (k) { listState.f = k; renderSites(); } });
function linkedNotes(hid) { return visibleNotes().filter((n) => Number(n.siteId) === Number(hid)); }
// The selected item's details sit at the top of the side panel, above whichever tab is open. On a phone the popup on the map
// carries the summary, so a tap on the map does not scroll the page away from it.
function revealDetail(fromMap) { if (!(fromMap && window.innerWidth <= 860)) $("site-detail").scrollIntoView({ block: "nearest" }); }
const RING = '<span class="dot big" style="background:#fff;border:3px solid #6b3fa0;width:14px;height:14px"></span>';
const CARD_X = '<button class="card-x" type="button">Close</button>';
function selectSite(hid, fromMap) {
  const f = state.cache.get(Number(hid)); if (!f) return;
  const p = f.properties; const linked = linkedNotes(hid); const staff = canEdit() && !!state.key;
  const notesHtml = linked.map((n) => '<p class="kid"><strong>Tribal note:</strong> ' + esc(n.title) + (staff ? " " + pill(n) : "") + (n.text ? "<br>" + esc(n.text) : "") + (staff ? '<br><button class="btn small" type="button" data-edit="' + esc(n.id) + '">Edit this note</button>' : "") + "</p>").join("");
  $("site-detail").innerHTML = '<div class="card">' + CARD_X + '<h2 class="pop">' + esc(p.Site_Name) + '</h2><p class="pop statusline">' + statusMark(p.Status) + esc(statusLabel(p.Status)) + ' <span class="muted">(state site)</span></p><dl>' +
    '<dt>State ID number</dt><dd>' + esc(p.Hazard_ID) + '</dd>' +
    '<dt>State file number</dt><dd>' + esc(p.File_Number) + '</dd>' +
    '<dt>Location</dt><dd>' + esc([p.Address_1, p.Address_2, p.City, p.Borough].filter(Boolean).join(", ")) + '<br>' + f.geometry.coordinates[1].toFixed(5) + ", " + f.geometry.coordinates[0].toFixed(5) + '</dd>' +
    (p.LUST_Site != null && p.LUST_Site !== "" ? '<dt>Leaking tank site</dt><dd>' + esc(/^(1|y|yes|true)$/i.test(String(p.LUST_Site)) ? "Yes" : /^(0|n|no|false)$/i.test(String(p.LUST_Site)) ? "No" : p.LUST_Site) + '</dd>' : "") +
    '<dt>State contact</dt><dd>' + esc((p.Staff || "").trim()) + (p.Phone ? ", " + esc(p.Phone) : "") + '</dd>' +
    '</dl>' + notesHtml + '<div class="row pop">' + (p.Site_Report_Link ? '<a href="' + esc(String(p.Site_Report_Link).replace("http://", "https://")) + '" target="_blank" rel="noopener">Open the state report on this site</a>' : "") +
    '<button class="btn priv small edit-only" type="button" id="site-add">+ Add a note</button></div></div>';
  const sa = $("site-add"); if (sa) sa.addEventListener("click", async () => { if (await ensureUnlocked()) showNoteForm(null, f.geometry.coordinates.slice(0, 2), Number(hid)); });
  $("site-detail").querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => { const k = state.notes.find((x) => x.id === b.dataset.edit); if (k) showNoteForm(k); }));
  map.flyTo({ center: f.geometry.coordinates, zoom: Math.max(map.getZoom(), 13), duration: 600 });
  revealDetail(fromMap);
}
function showPlume(p, fromMap) {
  const cat = PLUME[p.Plume_Cat] || PLUME.other; const date = p.EffectDate ? new Date(Number(p.EffectDate)) : null;
  const depth = [p.MinDepth, p.MaxDepth].filter((d) => d != null && d !== "").join(" to ");
  $("site-detail").innerHTML = '<div class="card">' + CARD_X + '<h2 class="pop">Groundwater plume: ' + esc(p.PlumeName || p.SiteName || "Unnamed") + '</h2><p class="pop statusline"><span class="sq" style="background:' + cat[1] + '"></span>' + esc(cat[0]) + (p.PrimaryCon ? ", mainly " + esc(p.PrimaryCon) : "") + '</p><dl>' +
    '<dt>State site</dt><dd>' + esc(p.SiteName) + (p.HazID ? " (state ID " + esc(p.HazID) + ")" : "") + '</dd>' +
    (p.Status ? '<dt>Status</dt><dd>' + esc(statusLabel(p.Status)) + '</dd>' : "") +
    (depth ? '<dt>Depth</dt><dd>' + esc(depth) + ' ft</dd>' : "") +
    (date && !isNaN(date) ? '<dt>Mapped as of</dt><dd>' + date.toLocaleDateString() + '</dd>' : "") +
    (p.SourceDoc ? '<dt>Source</dt><dd>' + esc(p.SourceDoc) + '</dd>' : "") +
    (p.Notes ? '<dt>Notes</dt><dd>' + esc(p.Notes) + '</dd>' : "") +
    '</dl><p class="muted">From the Alaska DEC Groundwater Plumes layer. Plume outlines are approximate.</p>' +
    (p.HazID && state.cache.has(Number(p.HazID)) ? '<div class="row pop"><button class="btn small" type="button" id="plume-site">Show the state site</button></div>' : "") + '</div>';
  const ps = $("plume-site"); if (ps) ps.addEventListener("click", () => selectSite(Number(p.HazID)));
  revealDetail(fromMap);
}
