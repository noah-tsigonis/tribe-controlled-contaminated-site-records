/* ---------- the panel that opens over the map ---------- */
// One panel at a time: details for whatever was tapped, the list of sites, or the public record.
const SHEET_TITLES = { detail: "Details", list: "List of sites", record: "Public record", log: "Change log" };
function openSheet(kind, title) {
  ["detail", "list", "record", "log"].forEach((k) => $("pane-" + k).hidden = k !== kind);
  $("sheet-title").textContent = title || SHEET_TITLES[kind]; const s = $("sheet"); s.dataset.kind = kind; s.hidden = false; $("sheet-body").scrollTop = 0;
}
function closeSheet() { $("sheet").hidden = true; }
$("sheet-close").addEventListener("click", closeSheet);
$("open-list").addEventListener("click", () => { $("site-search").value = ""; listState.q = ""; renderSites(); openSheet("list"); });
$("open-record").addEventListener("click", () => { renderRecord(); openSheet("record"); });
// Moves the map so the tapped site sits in the part the panel does not cover.
function flyToSite(coords) { const wide = window.innerWidth > 860; map.easeTo({ center: coords, zoom: Math.max(map.getZoom(), 13), duration: 600, offset: wide ? [-210, 0] : [0, -Math.round(window.innerHeight * 0.2)] }); }
map.on("click", (e) => {
  if (state.adding || $("sheet").hidden || $("sheet").dataset.kind !== "detail") return;
  const layers = ["sites", "notes", "plumes-fill"].filter((l) => map.getLayer(l));
  if (!map.queryRenderedFeatures(e.point, { layers }).length) closeSheet();
});

/* ---------- details ---------- */
const isStaff = () => canEdit() && !!state.key;
// Notes on a site, newest subject first. A note shows the date it is about (if it has one) and the date it was entered, which never changes.
const noteDay = (n) => n.about || String(n.created || "").slice(0, 10);
const noteLine = (n) => (n.about ? fmtDay(n.about) + ": " : "") + n.text;
function notesBox(list) {
  const staff = isStaff(); if (!list.length && !staff) return "";
  return '<div class="notes"><h3>Notes from the tribe' + (list.length ? " (" + list.length + ")" : "") + "</h3>" +
    (list.length ? list.slice().sort((a, b) => noteDay(b).localeCompare(noteDay(a))).map((n) => '<div class="note">' + (n.about ? '<p class="about">About ' + fmtDay(n.about) + "</p>" : "") + "<p>" + esc(n.text) + '</p><p class="muted fine">Entered ' + fmtStamp(n.created) + (staff && n.by ? " by " + esc(n.by) : "") + "</p>" +
      (staff ? "<p>" + shareTag(n) + ' <button class="btn small" type="button" data-edit="' + esc(n.id) + '">Edit</button></p>' : isExample(n) ? '<p><span class="pill ex">Example, not real</span></p>' : "") + "</div>").join("") : '<p class="muted">No notes yet.</p>') +
    (staff ? '<div><button class="btn priv small" type="button" id="note-add">+ Add a note</button></div>' : "") + "</div>";
}
function wireNotes(target, coords) {
  const na = $("note-add"); if (na) na.addEventListener("click", async () => { if (await ensureUnlocked()) showNoteForm(null, coords, target); });
  $("site-detail").querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => { const n = state.notes.find((x) => x.id === b.dataset.edit); if (n) showNoteForm(n); }));
}
function selectSite(hid) {
  const f = state.cache.get(Number(hid)); if (!f) return; const p = f.properties; const yn = (v) => /^(1|y|yes|true)$/i.test(String(v)) ? "Yes" : /^(0|n|no|false)$/i.test(String(v)) ? "No" : v;
  $("site-detail").innerHTML = '<h3 class="big">' + esc(p.Site_Name) + '</h3><p class="statusline">' + statusMark(p.Status) + esc(statusLabel(p.Status)) + ' <span class="muted">(state site)</span></p>' + notesBox(linkedNotes(hid)) +
    '<details class="tools"><summary>What the state has on record</summary><dl>' +
    "<dt>State ID number</dt><dd>" + esc(p.Hazard_ID) + "</dd><dt>State file number</dt><dd>" + esc(p.File_Number) + "</dd>" +
    "<dt>Location</dt><dd>" + esc([p.Address_1, p.Address_2, p.City, p.Borough].filter(Boolean).join(", ")) + "<br>" + f.geometry.coordinates[1].toFixed(5) + ", " + f.geometry.coordinates[0].toFixed(5) + "</dd>" +
    (p.LUST_Site != null && p.LUST_Site !== "" ? "<dt>Leaking tank site</dt><dd>" + esc(yn(p.LUST_Site)) + "</dd>" : "") +
    "<dt>State contact</dt><dd>" + esc((p.Staff || "").trim()) + (p.Phone ? ", " + esc(p.Phone) : "") + "</dd></dl></details>" +
    (p.Site_Report_Link ? '<p><a href="' + esc(String(p.Site_Report_Link).replace("http://", "https://")) + '" target="_blank" rel="noopener">Open the state report on this site</a></p>' : "");
  wireNotes({ siteId: Number(hid) }, f.geometry.coordinates.slice(0, 2));
  openSheet("detail", "State site"); flyToSite(f.geometry.coordinates);
}
function showPlace(id) {
  const n = visibleNotes().find((x) => x.id === id); if (!n) return; if (n.siteId) return selectSite(n.siteId); if (n.parentId) return showPlace(n.parentId);
  const staff = isStaff();
  $("site-detail").innerHTML = '<h3 class="big">' + esc(n.title) + '</h3><p class="statusline">' + (n.cstatus ? statusMark(n.cstatus) + esc(statusLabel(n.cstatus)) : "Cleanup status not known") + "</p><p>" + RING + "Added by the tribe" + (!staff && isExample(n) ? ' <span class="pill ex">Example, not real</span>' : "") + "</p>" +
    (n.text ? "<p>" + esc(n.text) + "</p>" : "") + '<p class="muted fine">Entered ' + fmtStamp(n.created) + (staff && n.by ? " by " + esc(n.by) : "") + "</p>" +
    (staff ? "<p>" + shareTag(n) + ' <button class="btn small" type="button" id="place-edit">Edit this place</button></p>' : "") + notesBox(childNotes(n.id));
  const pe = $("place-edit"); if (pe) pe.addEventListener("click", () => { const cur = state.notes.find((x) => x.id === id); if (cur) showNoteForm(cur); });
  wireNotes({ parentId: n.id }, n.coords.slice());
  openSheet("detail", "Place added by the tribe"); flyToSite(n.coords);
}
function showPlume(p) {
  const cat = PLUME[p.Plume_Cat] || PLUME.other;
  $("site-detail").innerHTML = '<h3 class="big">' + esc(p.PlumeName || p.SiteName || "Unnamed plume") + '</h3><p class="statusline"><span class="sq" style="background:' + cat[1] + '"></span>' + esc(cat[0]) + (p.PrimaryCon ? ", mainly " + esc(p.PrimaryCon) : "") + "</p>" +
    '<p class="muted">Contaminated groundwater mapped by the state. The outline is approximate.' + (p.SiteName ? " State site: " + esc(p.SiteName) + "." : "") + "</p>" +
    (p.HazID && state.cache.has(Number(p.HazID)) ? '<div><button class="btn small" type="button" id="plume-site">Show the state site</button></div>' : "");
  const ps = $("plume-site"); if (ps) ps.addEventListener("click", () => selectSite(Number(p.HazID)));
  openSheet("detail", "Groundwater plume");
}

/* ---------- list of sites ---------- */
// Everything near the community in one list: places the tribe added first, then state sites, most active first.
function nearSites() { const a = area(); return Array.from(state.cache.values()).filter((f) => km(a.center, f.geometry.coordinates) <= a.radius).sort((x, y) => order(x.properties.Status) - order(y.properties.Status) || String(x.properties.Site_Name).localeCompare(String(y.properties.Site_Name))); }
function listRow(html, onTap) { const li = document.createElement("li"); const b = document.createElement("button"); b.type = "button"; b.className = "item"; b.innerHTML = html; b.addEventListener("click", onTap); li.appendChild(b); return li; }
function renderSites() {
  const q = listState.q.trim().toLowerCase(); const match = (name) => !q || String(name).toLowerCase().includes(q); const staff = isStaff(); const a = area();
  const count = (k) => k ? ", " + k + " note" + (k === 1 ? "" : "s") + (staff ? "" : " from the tribe") : "";
  const places = visibleNotes().filter(isSite).filter((n) => match(n.title)); const sites = nearSites().filter((f) => match(f.properties.Site_Name));
  const ul = $("site-list"); ul.innerHTML = "";
  places.forEach((n) => ul.appendChild(listRow('<span class="nm">' + esc(n.title) + '</span><span class="st">' + RING + (n.cstatus ? statusMark(n.cstatus) + esc(statusLabel(n.cstatus)) : "Status not known") + ", added by the tribe" + count(childNotes(n.id).length) + "</span>" + (staff ? '<span class="st">' + shareTag(n) + "</span>" : ""), () => showPlace(n.id))));
  sites.forEach((f) => { const p = f.properties; ul.appendChild(listRow('<span class="nm">' + esc(p.Site_Name) + '</span><span class="st">' + statusMark(p.Status) + esc(statusLabel(p.Status)) + count(linkedNotes(p.Hazard_ID).length) + "</span>", () => selectSite(p.Hazard_ID))); });
  const total = places.length + sites.length;
  if (!total) ul.innerHTML = '<li class="muted">' + (q ? "Nothing matches that search." : "Nothing to show yet.") + "</li>";
  $("sites-title").textContent = q ? total + " match" + (total === 1 ? "" : "es") + "." : total + " sites within " + a.radiusMi + " miles of " + a.name + ". Tap one to see it on the map.";
  $("data-src").textContent = state.source;
}

/* ---------- public record ---------- */
// State sites are in the record unless an admin left them out. A place the tribe added is in only when it is shared.
// Admins see the left-out rows too, grayed, so they can put them back.
function recordRows(all) {
  const pub = state.published; const hide = new Set(state.hide); const staff = !!all && isAdmin() && !!state.key;
  const rows = nearSites().map((f) => { const p = f.properties; const where = [p.Address_1, p.Address_2, p.City].filter(Boolean).join(", ");
    return { inc: !hide.has(Number(p.Hazard_ID)), tog: "s:" + p.Hazard_ID, name: p.Site_Name, id: p.Hazard_ID, status: statusLabel(p.Status), controls: hasControls(p.Status) ? "Yes" : "No", where, lat: f.geometry.coordinates[1].toFixed(5), lon: f.geometry.coordinates[0].toFixed(5), notes: pub.filter((n) => Number(n.siteId) === Number(p.Hazard_ID)).map(noteLine).join(" | "), source: "Alaska DEC" }; })
    .concat((staff ? state.notes : pub).filter(isSite).map((n) => ({ inc: n.status === "public", tog: "t:" + n.id, name: n.title, id: "", status: n.cstatus ? statusLabel(n.cstatus) : "Not known", controls: n.cstatus ? (hasControls(n.cstatus) ? "Yes" : "No") : "", where: "Marked on the map by the tribe", lat: n.coords[1].toFixed(5), lon: n.coords[0].toFixed(5), notes: [n.text].concat(pub.filter((k) => k.parentId === n.id).map(noteLine)).filter(Boolean).join(" | "), source: "Tribe" })));
  return staff ? rows : rows.filter((r) => r.inc);
}
function renderRecord() {
  const a = area(); const pick = isAdmin() && !!state.key; const everything = recordRows(true); const rows = everything.filter((r) => r.inc); const out = everything.length - rows.length;
  $("record-intro").textContent = "The list the tribe gives the public: state sites within " + a.radiusMi + " miles of " + a.name + ", plus what the tribe has chosen to share. " + rows.length + " entries" + (pick && out ? ", " + out + " left out." : ".");
  const siteCell = (r) => esc(r.name) + '<br><span class="muted fine">' + (r.id ? "State ID " + esc(r.id) : "Added by the tribe") + "</span>" + (r.notes ? "<br><em>" + esc(r.notes) + "</em>" : "");
  const box = (r) => '<td><input type="checkbox" data-tog="' + esc(r.tog) + '"' + (r.inc ? " checked" : "") + ' aria-label="Include ' + esc(r.name) + ' in the public record"></td>';
  $("record-preview").innerHTML = "<table><thead><tr>" + (pick ? "<th>In</th>" : "") + "<th>Site</th><th>Status</th></tr></thead><tbody>" +
    (pick ? everything : rows).map((r) => "<tr" + (r.inc ? "" : ' style="opacity:.55"') + ">" + (pick ? box(r) : "") + "<td>" + siteCell(r) + "</td><td>" + esc(r.status) + "</td></tr>").join("") + "</tbody></table>";
  $("print-area").innerHTML = "<p><strong>DEMONSTRATION ONLY. Not an official record. Tribal entries are sample content.</strong></p><h1>DRAFT Public Record of Sites: " + esc(a.name) + "</h1><p>CERCLA 128(a) Tribal Response Program. Draft generated " + new Date().toLocaleDateString() + " from Alaska DEC Contaminated Sites data within " + a.radiusMi + " miles and tribal entries approved for public release. Not final until approved by the Tribal Council.</p>" +
    "<table><thead><tr><th>Site</th><th>Status</th><th>Land-use limits</th><th>Where</th><th>Coordinates</th></tr></thead><tbody>" + rows.map((r) => "<tr><td>" + esc(r.name) + "<br>" + (r.id ? "State ID " + esc(r.id) : "Added by the tribe") + (r.notes ? "<br><em>" + esc(r.notes) + "</em>" : "") + "</td><td>" + esc(r.status) + "</td><td>" + esc(r.controls) + "</td><td>" + esc(r.where || "Not listed") + "</td><td>" + r.lat + ", " + r.lon + "</td></tr>").join("") + "</tbody></table>";
}
$("record-preview").addEventListener("change", async (e) => {
  const t = e.target.dataset ? e.target.dataset.tog : null; if (!t || !isAdmin() || !state.key) return; const on = e.target.checked;
  if (t.startsWith("s:")) { const id = Number(t.slice(2)); const f = state.cache.get(id); await commit(() => { state.hide = on ? state.hide.filter((x) => x !== id) : state.hide.concat(id); logChange(on ? "Put back in the public record" : "Left out of the public record", f ? f.properties.Site_Name : "State site " + id, ""); }); }
  else { const n = state.notes.find((x) => x.id === t.slice(2)); if (!n) return; await commit(() => { n.status = on ? "public" : "private"; n.updated = new Date().toISOString(); logChange(on ? "Shared with the public" : "Stopped sharing", labelFor(n), ""); }); }
  afterTribalChange(); toast(on ? "Put in the public record" : "Left out of the public record");
});
$("print").addEventListener("click", () => window.print());
$("csv").addEventListener("click", () => {
  const rows = recordRows(); const cols = ["name", "id", "status", "controls", "lat", "lon", "where", "notes", "source"]; const q = (s) => '"' + String(s ?? "").replace(/"/g, '""') + '"';
  download("public-record-" + state.ws + ".csv", ["Site,State ID number,Status,Land-use limits,Latitude,Longitude,Where,Notes from the tribe (shared),Source"].concat(rows.map((r) => cols.map((c) => q(r[c])).join(","))).join(String.fromCharCode(10)), "text/csv");
});

/* ---------- roles, help, menu ---------- */
function applyRole() {
  document.body.dataset.role = state.role; $("role").value = state.role;
  if (!canEdit()) { lockNow(); stopAdding(); if ($("note-dlg").open) $("note-dlg").close(); }
  closeSheet(); afterTribalChange(); renderGuide(); openTribal();
}
const LOOK = ["Look.", "Tap any marker on the map to see what is known about it."];
const GUIDE = {
  admin: [LOOK, ["Add what your community knows.", "Add a place the state doesn't have, or tap any site and add a note. A note can carry the date it is about."], ["Choose what the public sees.", "Everything the tribe adds has one switch: show it to the public, or keep it private. The Public record is the list the public gets. Every change is kept in the change log, in the Menu."]],
  editor: [LOOK, ["Add what your community knows.", "Add a place the state doesn't have, or tap any site and add a note. A note can carry the date it is about."], ["An admin decides what is shared.", "What you add stays private to tribal staff until an admin turns on sharing."]],
  viewer: [LOOK, ["See what the tribe has shared.", "A purple ring marks a place the tribe added."], ["Read or print the public record.", "State sites plus what the tribe chose to share."]]
};
function renderGuide() { $("guide").innerHTML = '<ol class="steps">' + GUIDE[state.role].map(([b, t]) => "<li><strong>" + b + "</strong> " + t + "</li>").join("") + "</ol>"; }
$("help-open").addEventListener("click", () => { if (!$("help-dlg").open) $("help-dlg").showModal(); });
$("help-close").addEventListener("click", () => $("help-dlg").close());
$("help-dlg").addEventListener("close", () => store.set("trc-help-seen", true));
$("menu-open").addEventListener("click", () => { if (!$("menu-dlg").open) $("menu-dlg").showModal(); });
$("menu-close").addEventListener("click", () => $("menu-dlg").close());
function renderLog() {
  const items = state.log.slice().reverse();
  $("log-list").innerHTML = items.length ? items.map((e) => '<li class="log"><strong>' + esc(e.act) + ":</strong> " + esc(e.on) + (e.detail ? '<br><span class="muted">' + esc(e.detail) + "</span>" : "") + '<br><span class="muted fine">' + fmtStamp(e.at) + ", " + esc(e.by) + "</span></li>").join("") : '<li class="muted">No changes yet.</li>';
}
$("open-log").addEventListener("click", () => { $("menu-dlg").close(); renderLog(); openSheet("log"); });
$("role").addEventListener("change", (e) => { state.role = e.target.value; store.set("trc-role", state.role); applyRole(); });
$("signout").addEventListener("click", async () => { try { await fetch("/api/logout", { method: "POST" }); } catch (e) {} location.href = "/login.html"; });

/* ---------- map image ---------- */
// Downloads the current map view as a picture with a title, legend, date, credits and the DEMO mark. Only shared tribal
// places are drawn, even for an admin, so a private entry can never end up in a shared picture.
const EXPORT_CREDIT = {
  streets: "Basemap: OpenFreeMap, OpenMapTiles, data from OpenStreetMap contributors.",
  s2: "Basemap: Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017), CC BY 4.0.",
  usgs: "Basemap: USDA, USGS The National Map."
};
function grabMapCanvas() { return new Promise((resolve) => { map.once("render", () => { try { resolve(map.getCanvas().toDataURL("image/png")); } catch (e) { resolve(null); } }); map.triggerRepaint(); }); }
function waitIdle() { return new Promise((resolve) => { let done = false; const fin = () => { if (!done) { done = true; resolve(); } }; map.once("idle", fin); setTimeout(fin, 4000); map.triggerRepaint(); }); }
function wrapText(ctx, text, maxW) { const out = []; let line = ""; text.split(" ").forEach((w) => { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }); if (line) out.push(line); return out; }
async function exportMapImage() {
  const base = EXPORT_CREDIT[$("basemap").value] ? $("basemap").value : "streets";
  const btn = $("export-map"); btn.disabled = true; btn.textContent = "Making image..."; const was = !$("sheet").hidden; $("sheet").hidden = true;
  const src = map.getSource("notes"); const approved = { type: "FeatureCollection", features: state.published.filter(isSite).map((n) => ({ type: "Feature", geometry: { type: "Point", coordinates: n.coords }, properties: { id: n.id, st: "public", cs: n.cstatus || "" } })) };
  try {
    if (src) src.setData(approved);
    await waitIdle();
    const url = await grabMapCanvas(); if (!url) throw new Error("capture");
    const img = new Image(); await new Promise((ok, bad) => { img.onload = ok; img.onerror = bad; img.src = url; });
    const k = img.width / map.getContainer().clientWidth; const W = img.width, pad = 14 * k;
    const c = document.createElement("canvas"); const ctx = c.getContext("2d");
    const font = (px, bold) => { ctx.font = (bold ? "700 " : "400 ") + Math.round(px * k) + "px Arial, Helvetica, sans-serif"; };
    const a = area();
    const legend = [["tri", "#b3372a", "Active cleanup"], ["sq", "#b07a00", "Land-use limits"], ["circ", "#2f7d52", "Cleanup complete"], ["dia", "#7a8691", "Informational"], ["ring", "#6b3fa0", "Purple ring: added by the tribe"], ["sq", "#fd7f6f", "Shaded area: groundwater plume"]];
    font(12); const credit = "State data: Alaska DEC Contaminated Sites Program, pulled live " + new Date().toLocaleDateString() + ". Locations are approximate. " + EXPORT_CREDIT[base];
    const creditLines = wrapText(ctx, credit, W - 2 * pad);
    const rows = []; let x = pad, row = [];
    legend.forEach((it) => { const w = 16 * k + ctx.measureText(it[2]).width + 18 * k; if (x + w > W - pad && row.length) { rows.push(row); row = []; x = pad; } row.push([it, x]); x += w; }); if (row.length) rows.push(row);
    const headH = 26 * k, titleH = 46 * k, footH = pad + rows.length * 20 * k + 6 * k + creditLines.length * 16 * k + pad;
    c.width = W; c.height = headH + titleH + img.height + footH;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#8a1c12"; ctx.fillRect(0, 0, W, headH); ctx.fillStyle = "#ffffff"; font(13, true); ctx.textBaseline = "middle"; ctx.textAlign = "center";
    ctx.fillText("DEMONSTRATION ONLY. Not an official record. Tribal entries are made-up examples.", W / 2, headH / 2);
    ctx.textAlign = "left"; ctx.fillStyle = "#172129"; font(18, true); ctx.fillText("Contaminated sites near " + a.name + ", Alaska", pad, headH + 17 * k);
    font(12); ctx.fillStyle = "#5b6874"; ctx.fillText("Map made " + new Date().toLocaleString() + ". North is up.", pad, headH + 35 * k);
    ctx.drawImage(img, 0, headH + titleH);
    ctx.save(); ctx.translate(W / 2, headH + titleH + img.height / 2); ctx.rotate(-28 * Math.PI / 180); ctx.globalAlpha = 0.1; ctx.fillStyle = "#8a1c12"; ctx.textAlign = "center"; ctx.font = "700 " + Math.round(Math.min(W * 0.24, img.height * 0.34)) + "px Arial, Helvetica, sans-serif"; ctx.fillText("DEMO", 0, 0); ctx.restore();
    let y = headH + titleH + img.height + pad + 8 * k; font(12);
    rows.forEach((r) => { r.forEach(([it, lx]) => { ctx.fillStyle = it[1]; const cx = lx + 6 * k, u = 6 * k; ctx.beginPath();
      if (it[0] === "ring") { ctx.arc(cx, y, u - k, 0, 2 * Math.PI); ctx.strokeStyle = it[1]; ctx.lineWidth = 2.5 * k; ctx.stroke(); ctx.beginPath(); }
      else if (it[0] === "circ") ctx.arc(cx, y, u, 0, 2 * Math.PI); else if (it[0] === "tri") { ctx.moveTo(cx, y - u); ctx.lineTo(cx + u, y + u); ctx.lineTo(cx - u, y + u); } else if (it[0] === "dia") { ctx.moveTo(cx, y - u); ctx.lineTo(cx + u, y); ctx.lineTo(cx, y + u); ctx.lineTo(cx - u, y); } else ctx.rect(lx, y - u, 2 * u, 2 * u);
      ctx.closePath(); ctx.fill(); ctx.fillStyle = "#172129"; ctx.fillText(it[2], lx + 16 * k, y); }); y += 20 * k; });
    y += 6 * k; ctx.fillStyle = "#5b6874"; creditLines.forEach((l) => { ctx.fillText(l, pad, y); y += 16 * k; });
    const blob = await new Promise((ok) => c.toBlob(ok, "image/png")); if (!blob) throw new Error("blob");
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "map-" + state.ws + "-" + new Date().toISOString().slice(0, 10) + ".png"; document.body.appendChild(link); link.click(); setTimeout(() => { URL.revokeObjectURL(link.href); link.remove(); }, 500);
    toast("Map image downloaded. It shows only what the tribe has shared.");
  } catch (e) { toast("Couldn't make the map image. Try again."); }
  finally { if (src) src.setData(notesGeo()); $("sheet").hidden = !was; btn.disabled = false; btn.textContent = "Download map image"; }
}
$("export-map").addEventListener("click", exportMapImage);

/* ---------- start ---------- */
// This demo is one tribe's site. Older visits may have saved another community, a moved record area or a start view; drop them.
store.del("trc-start"); store.del("trc-area-evansville"); state.ws = "evansville";
if (!$("basemap").value) { $("basemap").value = "streets"; store.set("trc-basemap", "streets"); map.setStyle(STYLES.streets); setTimeout(() => ensureLayers(60), 250); }
if (map.cooperativeGestures) map.cooperativeGestures.disable(); // the map fills the screen now, so one finger should move it
applyRole(); fitArea(); loadArea(); loadPlumes(); loadView();
if (!store.get("trc-help-seen", false)) $("help-dlg").showModal();
