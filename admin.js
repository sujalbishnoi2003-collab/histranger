// Password-protected admin dashboard with AGGREGATE counts only. It never shows chat messages.
// Set ADMIN_PASSWORD in your host's environment variables. Without it, /admin does not exist.
const crypto = require("crypto");
const same = (a, b) => crypto.timingSafeEqual(crypto.createHash("sha256").update(String(a)).digest(), crypto.createHash("sha256").update(String(b)).digest());
module.exports = (app, getStats) => {
  const pass = process.env.ADMIN_PASSWORD, fails = new Map();
  const guard = (req, res, next) => {
    if (!pass) return res.status(404).send("Not found");
    const ip = req.ip, f = fails.get(ip) || { n: 0, until: 0 };
    if (f.until > Date.now()) return res.status(429).send("Too many attempts. Try again later.");
    const [type, b64] = (req.headers.authorization || "").split(" ");
    if (type === "Basic" && b64) {
      const [u, ...p] = Buffer.from(b64, "base64").toString().split(":");
      if (same(u, "admin") && same(p.join(":"), pass)) { fails.delete(ip); res.set("X-Robots-Tag", "noindex, nofollow"); return next(); }
      f.n++; if (f.n >= 8) { f.until = Date.now() + 15 * 60 * 1000; f.n = 0; } fails.set(ip, f);
    }
    res.set("WWW-Authenticate", 'Basic realm="HiStranger admin"').status(401).send("Login required");
  };
  app.get("/admin", guard, (_q, r) => r.sendFile(__dirname + "/private/admin.html"));
  app.get("/admin/stats", guard, (_q, r) => r.json(getStats()));
};
