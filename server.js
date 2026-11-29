// Anonymous random chat. Everything lives in memory; nothing is stored.
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
app.set("trust proxy", true);
app.get("/health", (_q, r) => r.send("ok"));
app.use(express.static(__dirname + "/public", { extensions: ["html"] }));
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e4 });

const num = (k, d) => Number(process.env[k]) || d;
const CFG = {
  GENDER_WAIT: num("FALLBACK_MS", 15000), // after this, same gender is allowed
  LOC_WAIT: num("LOC_MS", 8000),          // after this, other states are allowed
  TICK: num("TICK_MS", 1000),
  MAX_LEN: 500, RATE: 6, RATE_MS: 5000,
  REPORTS_TO_BAN: 3, BAN_MS: 60 * 60 * 1000,
};

const stats = { started: Date.now(), matches: 0, searches: 0, messages: 0, reports: 0, bans: 0, peak: 0 };
const history = [];            // one point per minute: people online
const waiting = new Set();     // sockets searching
const partners = new Map();    // socket.id -> partner socket
const reports = new Map();     // ip -> Set of reporter ips
const bans = new Map();        // ip -> expiry timestamp

const ipOf = (s) => (s.handshake.headers["x-forwarded-for"] || s.handshake.address || "").split(",")[0].trim();
const clean = (v) => (typeof v === "string" ? v.replace(/[<>&"']/g, "").replace(/\s+/g, " ").trim().slice(0, 40) : "");

// 2 = same district, 1 = same state, 0 = unknown, -1 = both given but different state
function tier(a, b) {
  const x = a.profile, y = b.profile;
  if (!x.state || !y.state) return 0;
  if (x.state.toLowerCase() !== y.state.toLowerCase()) return -1;
  return x.district && y.district && x.district.toLowerCase() === y.district.toLowerCase() ? 2 : 1;
}

function matchAll() {
  const now = Date.now(), list = [...waiting], cands = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.last === b.id || b.last === a.id) continue;           // no instant rematch
    const wait = Math.max(now - a.since, now - b.since);
    const opposite = a.profile.gender !== b.profile.gender;
    const t = tier(a, b);
    if (!opposite && wait < CFG.GENDER_WAIT) continue;           // prefer opposite gender first
    if (t < 0 && wait < CFG.LOC_WAIT) continue;                  // prefer nearby first
    cands.push({ a, b, t, score: (opposite ? 1000 : 0) + t * 100 + wait / 1000 });
  }
  cands.sort((p, q) => q.score - p.score);
  const used = new Set();
  for (const c of cands) {
    if (used.has(c.a) || used.has(c.b)) continue;
    used.add(c.a); used.add(c.b); pair(c.a, c.b, c.t);
  }
}

const info = (s, t) => ({ ...s.profile, near: t === 2 ? "district" : t === 1 ? "state" : null });
function pair(a, b, t) {
  waiting.delete(a); waiting.delete(b);
  partners.set(a.id, b); partners.set(b.id, a);
  a.last = b.id; b.last = a.id; stats.matches++;
  a.emit("matched", info(b, t));
  b.emit("matched", info(a, t));
}

function unpair(s) {
  waiting.delete(s);
  const p = partners.get(s.id);
  if (p) { partners.delete(s.id); partners.delete(p.id); p.emit("partner-left"); }
}

setInterval(matchAll, CFG.TICK);
// Live counts of people currently in the chat (searching or chatting), by gender
const counts = () => {
  let male = 0, female = 0;
  for (const s of io.sockets.sockets.values()) {
    if (s.profile && s.profile.gender === "male") male++;
    else if (s.profile && s.profile.gender === "female") female++;
  }
  return { male, female };
};
let dirty = true;
const mark = () => { dirty = true; };
setInterval(() => { if (dirty) { dirty = false; io.emit("stats", counts()); } }, 1000);

io.on("connection", (socket) => {
  const ip = ipOf(socket);
  if ((bans.get(ip) || 0) > Date.now()) { socket.emit("banned"); return socket.disconnect(true); }
  socket.emit("stats", counts());
  let stamps = [];

  socket.on("find", (p) => {
    const gender = p && p.gender, age = p && Number.isInteger(p.age) ? p.age : 0;
    if (!["male", "female"].includes(gender) || age < 18 || age > 99) return socket.emit("bad-profile");
    unpair(socket);
    socket.profile = { gender, age, state: clean(p.state), district: clean(p.district) };
    socket.since = Date.now();
    stats.searches++;
    mark();
    waiting.add(socket);
    socket.emit("waiting");
    matchAll();
  });
  socket.on("leave", () => unpair(socket));
  socket.on("exit", () => { unpair(socket); socket.profile = null; mark(); }); // back to the start screen

  socket.on("message", (text) => {
    const p = partners.get(socket.id);
    if (!p || typeof text !== "string") return;
    const now = Date.now();
    stamps = stamps.filter((t) => now - t < CFG.RATE_MS);
    if (stamps.length >= CFG.RATE) return socket.emit("slow-down");
    stamps.push(now); stats.messages++;
    const msg = text.trim().slice(0, CFG.MAX_LEN);
    if (msg) p.emit("message", msg);
  });
  socket.on("typing", (on) => { const p = partners.get(socket.id); if (p) p.emit("typing", !!on); });

  socket.on("report", () => {
    const p = partners.get(socket.id);
    if (!p) return;
    const target = ipOf(p);
    if (!reports.has(target)) reports.set(target, new Set());
    reports.get(target).add(ip); stats.reports++;
    if (reports.get(target).size >= CFG.REPORTS_TO_BAN) {
      bans.set(target, Date.now() + CFG.BAN_MS); reports.delete(target); stats.bans++;
      p.emit("banned"); p.disconnect(true);
    } else unpair(socket);
    socket.emit("reported");
  });

  socket.on("disconnect", () => { unpair(socket); mark(); });
});

function getStats() {
  const c = counts(), now = Date.now();
  let blockedNow = 0; for (const t of bans.values()) if (t > now) blockedNow++;
  return { ...stats, male: c.male, female: c.female, searching: waiting.size, chats: partners.size / 2, blockedNow, uptimeMs: now - stats.started, history };
}
setInterval(() => { const c = counts(), n = c.male + c.female; stats.peak = Math.max(stats.peak, n); history.push({ t: Date.now(), n }); if (history.length > 240) history.shift(); }, 60000);
require("./seo")(app);            // /chat hub, topic and state pages, sitemap.xml, robots.txt
require("./admin")(app, getStats); // /admin (needs ADMIN_PASSWORD)

server.listen(process.env.PORT || 3000, () => console.log("Chat running on port " + (process.env.PORT || 3000)));
