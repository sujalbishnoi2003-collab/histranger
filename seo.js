// Server-rendered SEO pages: hub (/chat), topic pages (/chat/:slug), state pages (/chat-in/:slug), sitemap.xml, robots.txt
const { TOPICS, COMMON_FAQ } = require("./seo-data");
const STATES = require("./states.json");
const SITE = "HiStranger";
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const base = (req) => (process.env.BASE_URL || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
const CSS = `<style>:root{--ink:#2e2a47;--mute:#6f6b8c;--card:rgba(255,255,255,.82);--line:rgba(130,115,190,.2);--pri:#7c66e8;--bg:radial-gradient(60rem 40rem at 10% -10%,#e7ddff 0,transparent 60%),radial-gradient(50rem 40rem at 100% 0,#ffdfe9 0,transparent 55%),#faf7ff}
@media(prefers-color-scheme:dark){:root{--ink:#f1eeff;--mute:#a8a3c7;--card:rgba(36,31,64,.82);--line:rgba(200,190,255,.14);--pri:#b3a3ff;--bg:radial-gradient(60rem 40rem at 10% -10%,#2f2260 0,transparent 60%),radial-gradient(50rem 40rem at 100% 0,#4a2142 0,transparent 55%),#14112a}}
*{box-sizing:border-box}body{margin:0;background:var(--bg) fixed;color:var(--ink);font:16px/1.7 Nunito,system-ui,-apple-system,"Segoe UI",sans-serif}
nav{display:flex;gap:6px 16px;flex-wrap:wrap;align-items:center;padding:14px 20px;max-width:860px;margin:0 auto;font-size:14px}nav b{margin-right:auto;font-size:20px}nav a{text-decoration:none;font-weight:600}
a{color:var(--pri)}main{max-width:860px;margin:0 auto 40px;padding:28px 24px;background:var(--card);border:1px solid var(--line);border-radius:24px}
h1{margin:6px 0 10px;font-size:clamp(26px,5vw,36px);line-height:1.2}h2{margin:28px 0 8px;font-size:21px}li,p{margin:6px 0}.crumb{font-size:13px;color:var(--mute)}
.btn{display:inline-block;background:linear-gradient(135deg,#8f7cf0,#f29bbb);color:#fff;text-decoration:none;font-weight:700;padding:14px 28px;border-radius:999px;margin:14px 0}
.grid{display:flex;flex-wrap:wrap;gap:8px}.grid a{border:1px solid var(--line);border-radius:999px;padding:6px 14px;font-size:14px;text-decoration:none;background:rgba(255,255,255,.4)}
details{border:1px solid var(--line);border-radius:14px;padding:10px 16px;margin:8px 0}summary{cursor:pointer;font-weight:700}</style>`;

const chips = (items) => `<div class="grid">${items.map(([h, t]) => `<a href="${h}">${esc(t)}</a>`).join("")}</div>`;
const faqHtml = (f) => f.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("");
function layout(req, { path, title, desc, h1, crumbs, body }) {
  const b = base(req);
  const ld = { "@context": "https://schema.org", "@graph": [
    { "@type": "WebApplication", name: SITE, url: b + "/", applicationCategory: "SocialNetworkingApplication", operatingSystem: "Web", offers: { "@type": "Offer", price: "0", priceCurrency: "INR" } },
    { "@type": "BreadcrumbList", itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c[0], item: b + c[1] })) } ] };
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${b + path}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:type" content="website"><meta property="og:url" content="${b + path}"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;800&display=swap"><script type="application/ld+json">${JSON.stringify(ld)}</script>${CSS}</head><body><nav><b>${SITE}</b><a href="/">Home</a><a href="/chat">Chat hub</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a></nav><main><div class="crumb">${crumbs.map((c) => `<a href="${c[1]}">${esc(c[0])}</a>`).join(" › ")}</div><h1>${esc(h1)}</h1>${body}<p><a class="btn" href="/">Start chatting now</a></p><p class="crumb">18+ only. Be respectful and never share personal details. <a href="/guidelines">Community guidelines</a></p></main></body></html>`;
}
const topicLinks = () => TOPICS.map((t) => [`/chat/${t.slug}`, t.h1.split(":")[0]]);
const stateLinks = (list) => list.map((s) => [`/chat-in/${s.slug}`, `Chat in ${s.name}`]);

module.exports = (app) => {
  app.get("/chat", (req, res) => {
    const body = `<p>${SITE} is a free, anonymous chat where you meet someone new in seconds. Matching tries the <b>opposite gender first</b> and <b>people near you first</b>, then widens to anyone available, so you are never left waiting for long. No sign-up, nothing saved, 18+ only.</p>
<h2>Popular chats</h2>${chips(topicLinks())}<h2>Chat by state or city</h2>${chips(stateLinks(STATES))}
<h2>Common questions</h2>${faqHtml(COMMON_FAQ)}`;
    res.send(layout(req, { path: "/chat", title: "Free Chat with Strangers in India – Hindi Chat, Random Chat & More | HiStranger", desc: "Free anonymous chat for India: random chat, Hindi chat room, chat near you and more. Opposite gender first, nearby first. No sign-up. 18+.", h1: "Chat with Strangers in India: Free, Anonymous, Nearby First", crumbs: [["Home", "/"], ["Chat hub", "/chat"]], body }));
  });
  app.get("/chat/:slug", (req, res, next) => {
    const t = TOPICS.find((x) => x.slug === req.params.slug);
    if (!t) return next();
    const others = TOPICS.filter((x) => x !== t).map((x) => [`/chat/${x.slug}`, x.h1.split(":")[0]]);
    const body = `<p>${esc(t.intro)}</p><h2>Why people use it</h2><ul>${t.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul><h2>How it works</h2><ol><li>Choose Female or Male and your age (18+).</li><li>Optionally add your state and district.</li><li>Press Start. A popup tells you when someone is found.</li></ol><h2>Questions</h2>${faqHtml([...t.faq, ...COMMON_FAQ])}<h2>More ways to chat</h2>${chips([...others, ...stateLinks(STATES.slice(0, 8))])}`;
    res.send(layout(req, { path: `/chat/${t.slug}`, title: t.title, desc: t.desc, h1: t.h1, crumbs: [["Home", "/"], ["Chat hub", "/chat"], [t.h1.split(":")[0], `/chat/${t.slug}`]], body }));
  });
  app.get("/chat-in/:slug", (req, res, next) => {
    const i = STATES.findIndex((x) => x.slug === req.params.slug);
    if (i < 0) return next();
    const s = STATES[i], n = s.name, langs = [...new Set([s.lang, "Hindi", "English"])].join(", ");
    const near = [1, 2, 3, 4, 5, 6].map((k) => STATES[(i + k) % STATES.length]);
    const faq = [F2(`Is chat in ${n} free?`, `Yes. ${SITE} is free with no sign-up. Choose your details, add ${n} as your state, and start.`), F2(`Will I only meet people from ${n}?`, `No. We try your district first, then ${n}, then anyone available after a few seconds, so you are not left waiting.`), F2("Is it safe?", "It is for adults 18+, anonymous, and nothing is saved. Never share personal details, and use the Report button if someone breaks the rules.")];
    const body = `<p>Looking for someone to talk to in ${esc(n)}? ${SITE} is a free, anonymous chat where you can meet new people without signing up. Tell us your state and we try to match you with people near you first, so conversations feel closer to home.</p><p>Add your district too, for example ${esc(s.cities.join(", "))}. People from the same district come first, then the same state, then anyone available. Type in ${esc(langs)} or Hinglish: it is a text chat, so you choose the language.</p><p>If nobody from ${esc(n)} is online yet, the search widens after a few seconds. Opposite gender is tried first, with a fallback to anyone available.</p><h2>Questions</h2>${faqHtml(faq)}<h2>Related chats</h2>${chips([...topicLinks().slice(0, 6), ...stateLinks(near)])}`;
    res.send(layout(req, { path: `/chat-in/${s.slug}`, title: `Chat with Strangers in ${n} – Free Local Chat | ${SITE}`, desc: `Free anonymous chat in ${n}. Add your district (${s.cities.slice(0, 3).join(", ")}) and meet people near you first. No sign-up, 18+ only.`, h1: `Chat with Strangers in ${n}`, crumbs: [["Home", "/"], ["Chat hub", "/chat"], [n, `/chat-in/${s.slug}`]], body }));
  });
  app.get("/sitemap.xml", (req, res) => {
    const b = base(req);
    const urls = ["/", "/chat", ...TOPICS.map((t) => `/chat/${t.slug}`), ...STATES.map((s) => `/chat-in/${s.slug}`), "/terms", "/privacy", "/guidelines", "/grievance"];
    res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${b}${u}</loc></url>`).join("")}</urlset>`);
  });
  app.get("/robots.txt", (req, res) => res.type("text/plain").send(`User-agent: *\nAllow: /\nDisallow: /admin\nSitemap: ${base(req)}/sitemap.xml\n`));
};
function F2(q, a) { return [q, a]; }
