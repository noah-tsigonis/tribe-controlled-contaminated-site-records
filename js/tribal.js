/* ---------- example entries (made up for the demo, never real) ---------- */
const EX_NOTE = " This is a made-up example for the demo. It is not real information about this place or this community.";
const SAMPLES = {
  "evansville": [
    { n: 1, status: "public", title: "EXAMPLE (not real): Old fish camp landing", text: "Shows how a tribe could add a local place the state record doesn't have.", coords: [-151.5720, 66.9040] },
    { n: 2, cs: "Active", status: "public", title: "EXAMPLE (not real): Old drums seen along a trail", text: "Shows a place people know about that isn't in the state database, shared with the public.", coords: [-151.4480, 66.9440] },
    { n: 3, cs: "Cleanup Complete", status: "private", title: "EXAMPLE (not real): Old tank site, cleaned up", text: "Shows an entry that is not shared yet. It stays private to tribal staff until an admin turns on sharing.", coords: [-151.4950, 66.9020] },
    { n: 4, status: "private", title: "EXAMPLE (not real): Place families get water", text: "Shows the kind of entry a tribe may want to keep private.", coords: [-151.5400, 66.9520] },
    { n: 5, parent: 2, status: "public", about: "2005-03-07", created: "2026-12-17T01:00:00.000Z", text: "Shows a dated note. On this date an agency took soil samples here.", coords: [-151.4480, 66.9440] }
  ]
};
const isExample = (n) => String(n && n.id).startsWith("example-");
function sampleNotes(ws) { return (SAMPLES[ws] || []).map((x) => ({ id: "example-" + ws + "-" + x.n, title: x.title || "", kind: "", siteId: null, parentId: x.parent ? "example-" + ws + "-" + x.parent : null, about: x.about || "", created: x.created || "2026-12-15T00:00:00.000Z", text: x.text + EX_NOTE, cstatus: x.cs || "", status: x.status, coords: x.coords.slice(), village: ws, updated: "2026-12-15T00:00:00.000Z", by: "demo" })); }

/* ---------- the tribe's own entries ---------- */
state.hide = []; // ID numbers of state sites this tribe left out of its public record
state.log = []; // the change log: one entry per change, never edited
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (buf) => { let s = ""; const a = new Uint8Array(buf); for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function deriveKey(pass, salt) {
  const base = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 250000, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
function publicCopy(n) { return { id: n.id, title: n.title, kind: n.kind, siteId: n.siteId || null, parentId: n.parentId || null, text: n.text || "", coords: n.coords, village: state.ws, updated: n.updated, cstatus: n.cstatus || "", created: n.created || "", about: n.about || "" }; }
// A note on a place is only public while the place is, so a shared note can never give away a private place.
function isPublished(n) { if (n.status !== "public") return false; if (!n.parentId) return true; const p = state.notes.find((x) => x.id === n.parentId); return !!p && p.status === "public"; }
async function seal() {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, state.key, enc.encode(JSON.stringify({ notes: state.notes, log: state.log, seeded: 4 })));
  return { v: 1, salt: b64(state.salt), iv: b64(iv), data: b64(ct), updated: new Date().toISOString(), pub: state.notes.filter(isPublished).map(publicCopy), hide: state.hide };
}
async function openVault(vault, pass) {
  const salt = unb64(vault.salt); const key = await deriveKey(pass, salt);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(vault.iv) }, key, unb64(vault.data));
  return { key, salt, data: JSON.parse(dec.decode(pt)) };
}
const LOCAL = () => "trc-demo-vault-" + state.ws;
function cleanPub(v) { if (!v) { const all = sampleNotes(state.ws); return all.filter((n) => n.status === "public" && (!n.parentId || all.some((p) => p.id === n.parentId && p.status === "public"))); } return Array.isArray(v.pub) ? v.pub.filter((n) => n && Array.isArray(n.coords) && n.coords.length === 2 && n.coords.every((x) => typeof x === "number")).map((n) => Object.assign({}, n, { status: "public" })) : []; }
async function fetchVault() {
  const ws = state.ws;
  try {
    const r = await api("/api/vault?ws=" + ws, { cache: "no-store" });
    if (!r.ok) throw new Error("nostore");
    const v = await r.json(); if (ws !== state.ws) return null; state.localMode = false; state.vault = v.empty ? null : v;
  } catch (e) {
    if (ws !== state.ws) return null; state.localMode = true; state.vault = store.get(LOCAL(), null);
  }
  state.published = cleanPub(state.vault); state.hide = state.vault && Array.isArray(state.vault.hide) ? state.vault.hide.map(Number) : []; return state.vault;
}
async function storeVault(v) {
  if (state.localMode) { try { localStorage.setItem(LOCAL(), JSON.stringify(v)); } catch (e) { toast("Couldn't save on this device."); return false; } }
  else { try { const r = await api("/api/vault?ws=" + state.ws, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) }); if (!r.ok) throw new Error(); } catch (e) { toast("Couldn't save to the server. Try again."); return false; } }
  state.vault = v; state.published = cleanPub(v); return true;
}
async function persist() { const v = await seal(); const ok = await storeVault(v); return ok ? v : null; }
function lockNow() { state.key = null; state.salt = null; state.notes = []; state.log = []; }
function afterTribalChange() { renderTribal(); refreshMap(); renderRecord(); }

// Each tribe has its own website, so there is no password step: choosing admin or editor opens the tribe's entries.
// The demo still stores them encrypted, with a fixed key. In the real tool the staff sign-in is what keeps them private.
let opening = null;
// Older saves had three sharing levels and separate notes on places. Now an entry is shared or not, and a place has one description.
function migrate(old, ws) {
  const mine = old.filter((n) => !isExample(n)).map((n) => Object.assign({}, n, { status: n.status === "public" ? "public" : "private", cstatus: n.cstatus || "" }));
  mine.filter((n) => n.parentId).forEach((k) => { const p = mine.find((x) => x.id === k.parentId); if (p) p.text = [p.text, k.title + (k.text ? ": " + k.text : "")].filter(Boolean).join(" "); });
  return sampleNotes(ws).concat(mine.filter((n) => !n.parentId));
}
async function doUnlock(ws) {
  const vault = await fetchVault(); if (ws !== state.ws) return false;
  let key, salt, notes, log = [], changed = false;
  if (!vault) { salt = crypto.getRandomValues(new Uint8Array(16)); key = await deriveKey(DEMO_PASS, salt); notes = sampleNotes(ws); changed = true; }
  else {
    try { const o = await openVault(vault, DEMO_PASS); key = o.key; salt = o.salt; notes = o.data.notes || []; log = Array.isArray(o.data.log) ? o.data.log : [];
      if (o.data.seeded !== 4) { if (o.data.seeded !== 3) notes = migrate(notes, ws); const have = new Set(notes.map((n) => n.id)); notes = notes.concat(sampleNotes(ws).filter((n) => !have.has(n.id))); changed = true; }
      notes.forEach((n) => { if (!n.created) { n.created = n.updated || new Date().toISOString(); changed = true; } }); } // entries from before the entered date was kept
    catch (e) { toast("The saved entries can't be opened in this demo."); return false; }
  }
  if (ws !== state.ws || !canEdit()) return false;
  state.key = key; state.salt = salt; state.notes = notes; state.log = log;
  if (changed && !(await persist()) && !vault) lockNow();
  return !!state.key;
}
function autoUnlock() {
  if (state.key) return Promise.resolve(true);
  if (opening && opening.ws === state.ws) return opening.p;
  const p = doUnlock(state.ws).finally(() => { if (opening && opening.p === p) opening = null; });
  opening = { ws: state.ws, p }; return p;
}
async function ensureUnlocked() { if (!canEdit()) return false; if (state.key) return true; return autoUnlock(); }
async function openTribal() { if (canEdit()) await autoUnlock(); else await fetchVault(); afterTribalChange(); }

/* ---------- who, when, and the change log ---------- */
const ROLE_NAME = { admin: "Admin", editor: "Editor", viewer: "Viewer" };
function who() { const u = String(store.get("trc-user", "") || "").slice(0, 40); return (u ? u + ", " : "") + ROLE_NAME[state.role]; }
// Times are shown in Alaska time, whatever clock the device is on.
function fmtStamp(iso) { const d = new Date(iso); return !iso || isNaN(d) ? "date not recorded" : d.toLocaleString("en-US", { timeZone: "America/Anchorage", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }); }
function fmtDay(ymd) { const p = String(ymd || "").split("-"); return p.length === 3 ? Number(p[1]) + "/" + Number(p[2]) + "/" + p[0] : ""; }
function labelFor(n) {
  if (isSite(n)) return n.title;
  if (n.parentId) { const p = state.notes.find((x) => x.id === n.parentId); return "Note on " + (p ? p.title : "a place"); }
  const f = state.cache.get(Number(n.siteId)); return "Note on " + (f ? f.properties.Site_Name : "state site " + n.siteId);
}
// Every change to what the tribe keeps is written down: what happened, to what, when, and by whom. Entries are never edited.
function logChange(act, on, detail) { state.log.push({ at: new Date().toISOString(), by: who(), act, on: String(on || "").slice(0, 200), detail: String(detail || "").slice(0, 600) }); if (state.log.length > 1000) state.log = state.log.slice(-1000); }
// Makes a change and saves it. If the save fails, everything goes back the way it was, the log included.
async function commit(change) { const snap = [JSON.stringify(state.notes), JSON.stringify(state.log), state.hide.slice()]; change(); if (await persist()) return true; state.notes = JSON.parse(snap[0]); state.log = JSON.parse(snap[1]); state.hide = snap[2]; return false; }

/* ---------- adding and editing ---------- */
// One sharing switch per entry: the public can see it, or only tribal staff can. Only an admin can turn it on.
function shareTag(n) {
  const waits = n.status === "public" && n.parentId && !isPublished(n);
  return (isExample(n) ? '<span class="pill ex">Example, not real</span> ' : "") + (waits ? '<span class="pill private">Shows once the place is shared</span>' : n.status === "public" ? '<span class="pill public">Shared with the public</span>' : '<span class="pill private">Not shared</span>');
}
function stopAdding() { state.adding = false; document.body.classList.remove("adding"); $("add-banner").hidden = true; }
async function startAdding() { if (!(await ensureUnlocked())) return; closeSheet(); state.adding = true; document.body.classList.add("adding"); $("add-banner").hidden = false; }
$("add-info").addEventListener("click", startAdding);
$("add-cancel").addEventListener("click", stopAdding);
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state.adding) stopAdding(); });
// One form, three uses: a place, a note on a place, or a note on a state site. For a new note, target says what it goes on.
function showNoteForm(note, coords, target) {
  const t = note ? { siteId: note.siteId, parentId: note.parentId } : target || {}; const isNote = !!(t.siteId || t.parentId);
  state.editing = note ? note.id : null; state.pending = note ? note.coords : coords; state.target = isNote ? { siteId: t.siteId ? Number(t.siteId) : null, parentId: t.parentId || null } : null;
  $("note-form-title").textContent = isNote ? (note ? "Edit this note" : "Add a note") : note ? "Edit this place" : "Add a place";
  $("n-on").hidden = !isNote; $("n-on").textContent = isNote ? labelFor({ siteId: t.siteId, parentId: t.parentId }).replace("Note on ", "On: ") : "";
  $("n-title").parentElement.hidden = isNote; $("n-cstatus").parentElement.hidden = isNote; $("n-about").parentElement.hidden = !isNote;
  $("n-text-label").textContent = isNote ? "Note" : "What do people know about it?";
  $("n-title").value = note && !isNote ? note.title : ""; $("n-cstatus").value = note && note.cstatus ? note.cstatus : ""; $("n-about").value = note && note.about ? note.about : ""; $("n-text").value = note ? note.text || "" : "";
  $("n-share").checked = !!note && note.status === "public"; $("n-share").disabled = !isAdmin();
  $("n-hint").textContent = isAdmin() ? "Leave this off to keep it private to tribal staff." : note && note.status === "public" ? "This is shared now. If you change it, it goes back to private until an admin shares it again." : "What editors add is private. Only an admin can share it.";
  $("n-entered").textContent = note ? "Entered " + fmtStamp(note.created) + (note.by ? " by " + note.by : "") + ". The entered date can't be changed." : "The date and time you save this will be recorded and can't be changed.";
  $("n-delete").hidden = !note;
  if (!$("note-dlg").open) $("note-dlg").showModal(); (isNote ? $("n-text") : $("n-title")).focus();
}
function reopen(t, id) { if (t && t.siteId) selectSite(t.siteId); else if (t && t.parentId) showPlace(t.parentId); else if (id) showPlace(id); else closeSheet(); }
$("n-cancel").addEventListener("click", () => $("note-dlg").close());
$("n-save").addEventListener("click", async () => {
  if (!state.key || !canEdit()) return;
  const t = state.target; const next = { title: t ? "" : $("n-title").value.trim(), cstatus: t ? "" : $("n-cstatus").value, about: t ? $("n-about").value : "", text: $("n-text").value.trim() };
  if (!t && !next.title) { $("n-title").focus(); toast("Give it a name first."); return; }
  if (t && !next.text) { $("n-text").focus(); toast("Write the note first."); return; }
  const cur = state.editing ? state.notes.find((n) => n.id === state.editing) : null; const now = new Date().toISOString();
  const diffs = cur ? Object.keys(next).filter((k) => (cur[k] || "") !== next[k]) : [];
  // Admins set sharing. An editor's new entry is private, and an editor's change to a shared entry makes it private again.
  const status = isAdmin() ? ($("n-share").checked ? "public" : "private") : cur && !diffs.length ? cur.status : "private";
  if (cur && !diffs.length && status === cur.status) { $("note-dlg").close(); return; }
  let id = state.editing;
  const ok = await commit(() => {
    if (cur) {
      const names = { title: "Name", cstatus: "Cleanup status", about: "Date it is about", text: t ? "Note" : "Description" };
      const was = (k) => k === "cstatus" ? (cur[k] ? statusLabel(cur[k]) : "Not known") : k === "about" ? (fmtDay(cur[k]) || "none") : (cur[k] || "(empty)");
      if (diffs.length) logChange("Edited", labelFor(cur), diffs.map((k) => names[k] + " was: " + was(k)).join(" | "));
      if (status !== cur.status) logChange(status === "public" ? "Shared with the public" : "Stopped sharing", labelFor(cur), isAdmin() ? "" : "Changed by an editor, so it went back to private.");
      Object.assign(cur, next, { status, updated: now });
    } else {
      id = crypto.randomUUID();
      const n = Object.assign({ id, kind: "", siteId: t ? t.siteId : null, parentId: t ? t.parentId : null, coords: state.pending, village: state.ws, created: now, by: who(), status, updated: now }, next);
      state.notes.push(n); logChange(t ? "Added a note" : "Added a place", labelFor(n), (t ? next.text.slice(0, 200) + " " : "") + (status === "public" ? "(Shared with the public.)" : "(Private.)"));
    }
  });
  if (!ok) return;
  $("note-dlg").close(); afterTribalChange(); reopen(t, id);
  toast(status === "public" ? "Saved. The public can see it." : "Saved. Only tribal staff can see it.");
});
$("n-delete").addEventListener("click", async () => {
  const cur = state.editing ? state.notes.find((n) => n.id === state.editing) : null; if (!isAdmin() || !cur) return;
  const kids = state.notes.filter((n) => n.parentId === cur.id).length;
  if (!confirm(kids ? "Delete this place and the " + kids + " note" + (kids === 1 ? "" : "s") + " on it? This can't be undone." : "Delete this? It can't be undone.")) return;
  const t = state.target;
  const ok = await commit(() => { logChange("Deleted", labelFor(cur), "It said: " + (cur.text || "(empty)").slice(0, 300) + (kids ? " | " + kids + " note" + (kids === 1 ? "" : "s") + " on it deleted too." : "")); state.notes = state.notes.filter((n) => n.id !== cur.id && n.parentId !== cur.id); });
  if (!ok) return;
  $("note-dlg").close(); afterTribalChange(); reopen(t, null); toast("Deleted");
});
function renderTribal() { renderSites(); }
