// Content-Security-Policy and the other security headers: the headers on
// pages and API routes, no violation on the main pages (CodeMirror, xterm,
// Font Awesome, template logos), an injected inline script is blocked and
// reported once, embedding in a frame is refused, KONTAMA_FRAME_ANCESTORS.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
let fails = 0;
const check = (n, ok, x) => { console.log((ok ? "ok   " : "FAIL ") + n + (ok ? "" : "  -> " + JSON.stringify(x))); if (!ok) fails++; };
const S = process.env.E2E_WORK;
const REPO = process.env.E2E_REPO;
const BASE = "http://localhost:5001";
// run.sh fails a run on any "CSP blocked" line except the ones of this page
const SELFTEST = "/csp-selftest";

(async () => {
  // ---- Headers
  const page = await fetch(BASE + "/");
  const csp = page.headers.get("content-security-policy") ?? "";
  const dir = Object.fromEntries(csp.split(";").map(d => d.trim().split(/\s+/)).map(([ k, ...v ]) => [ k, v.join(" ") ]));
  check("CSP on the page", dir["default-src"] === "'self'" && dir["script-src"] === "'self'" && dir["object-src"] === "'none'", csp);
  check("inline styles allowed, scripts not", dir["style-src"] === "'self' 'unsafe-inline'" && !/unsafe/.test(dir["script-src"]), dir);
  check("images: self, data and https", dir["img-src"] === "'self' data: https:", dir["img-src"]);
  check("socket only to the same origin", dir["connect-src"] === "'self'", dir["connect-src"]);
  check("no framing by default", dir["frame-ancestors"] === "'none'" && page.headers.get("x-frame-options") === "DENY", [ dir["frame-ancestors"], page.headers.get("x-frame-options") ]);
  check("base and form targets", dir["base-uri"] === "'self'" && dir["form-action"] === "'self'", dir);
  check("reports go to the server", dir["report-uri"] === "/api/csp-report", dir["report-uri"]);
  check("nosniff and referrer policy", page.headers.get("x-content-type-options") === "nosniff" && page.headers.get("referrer-policy") === "same-origin");
  const deep = await fetch(BASE + "/compose/demo");
  check("SPA routes too", deep.headers.get("content-security-policy") === csp);
  const js = (await page.text()).match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  const asset = await fetch(BASE + js);
  check("static assets too", asset.ok && asset.headers.get("x-content-type-options") === "nosniff" && asset.headers.get("content-security-policy") === csp, js);
  const api = await fetch(BASE + "/api/oidc/login", { redirect: "manual" });
  check("API routes too", api.headers.get("content-security-policy") === csp, api.status);

  // ---- Report route: bad and odd bodies are ignored
  const post = (body, type = "application/csp-report") => fetch(BASE + "/api/csp-report", { method: "POST", headers: { "content-type": type }, body });
  check("report accepted", (await post(JSON.stringify({ "csp-report": { "document-uri": BASE + SELFTEST + "?token=secret", "effective-directive": "img-src", "blocked-uri": "https://evil.example/x.png?leak=1" } }))).status === 204);
  check("not JSON: refused", (await post("{nope")).status === 400);
  check("too big: refused", (await post(JSON.stringify({ "csp-report": { "blocked-uri": "x".repeat(20000) } }))).status === 413);
  check("other shape: ignored", (await post(JSON.stringify({ hello: 1 }), "application/json")).status === 204);

  // ---- The main pages: no violation
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", e => window.__csp.push(`${e.effectiveDirective} ${e.blockedURI} ${location.pathname}`));
  });
  const errors = [];
  p.on("pageerror", e => errors.push(e.message));
  await p.goto(BASE + "/");
  await p.fill("#floatingInput", "admin"); await p.fill("#floatingPassword", "Sh0tsPassw0rd!x"); await p.click("button[type=submit]");
  await p.waitForSelector(".rail__item", { timeout: 15000 });
  const violations = [];
  const visit = async (path, selector) => {
    await p.evaluate(to => document.querySelector("#app")._vnode.component.proxy.$router.push(to), path);
    await p.waitForSelector(selector, { timeout: 15000 }).catch(() => violations.push(`${path}: ${selector} not shown`));
    await p.waitForTimeout(700);
    violations.push(...await p.evaluate(() => window.__csp.splice(0)));
  };
  await visit("/", ".rail__item");
  await visit("/compose/demo?tab=compose", ".cm-editor");
  await visit("/compose/demo?tab=logs", "#stack-tab-logs[aria-selected=true]");
  await visit("/compose/demo?tab=terminal", ".xterm");
  await visit("/images", "table");
  await visit("/templates", ".template-card");
  await visit("/security", "h1");
  await visit("/settings/globalEnv", ".cm-editor");
  await visit("/logs/server", "h1");
  // A fresh load of a deep link, not only navigation inside the app
  await p.goto(BASE + "/compose/demo?tab=compose"); await p.waitForSelector(".cm-editor", { timeout: 15000 });
  await p.waitForTimeout(700);
  violations.push(...await p.evaluate(() => window.__csp.splice(0)));
  check("no violation on the main pages", violations.length === 0, violations);
  check("no page errors", errors.length === 0, errors);
  const styled = await p.evaluate(() => getComputedStyle(document.querySelector(".cm-editor")).display !== "" && document.querySelectorAll("svg.svg-inline--fa").length > 0);
  check("editor and icons styled", styled);
  await p.screenshot({ path: S + "/csp-compose.png" });

  // ---- An injected inline script doesn't run and is reported once
  await p.goto(BASE + SELFTEST); await p.waitForTimeout(1500);
  const ran = await p.evaluate(async () => {
    for (let i = 0; i < 2; i++) {
      const s = document.createElement("script"); s.textContent = "window.__injected = 1"; document.body.appendChild(s);
    }
    await new Promise(r => setTimeout(r, 300));
    return { injected: window.__injected === 1, seen: window.__csp.splice(0) };
  });
  check("inline script blocked", !ran.injected && ran.seen.length === 2 && ran.seen.every(v => v.startsWith("script-src-elem inline")), ran);
  let log = "";
  for (let i = 0; i < 20 && !/CSP blocked inline \(script-src-elem\)/.test(log); i++) {
    await p.waitForTimeout(250); log = fs.readFileSync(S + "/server.log", "utf8");
  }
  const lines = log.split("\n").filter(l => l.includes("CSP blocked"));
  check("logged once, without query", lines.filter(l => /inline \(script-src-elem\) on http:\/\/localhost:5001\/csp-selftest$/.test(l.trim())).length === 1, lines);
  check("report body shortened, no query", lines.some(l => /https:\/\/evil\.example\/x\.png \(img-src\) on http:\/\/localhost:5001\/csp-selftest$/.test(l.trim())) && !/leak=|token=secret/.test(log), lines);
  check("only self-test reports", lines.every(l => l.includes(SELFTEST) || l.includes("(frame-ancestors)")), lines);

  // ---- Embedding is refused
  const framer = await ctx.newPage();
  await framer.setContent(`<iframe id="f" src="${BASE}${SELFTEST}" width="800" height="600"></iframe>`);
  await framer.waitForTimeout(2000);
  const framed = framer.frames().find(f => f !== framer.mainFrame());
  const loaded = framed ? await framed.evaluate(() => !!document.querySelector("#app")).catch(() => false) : false;
  check("not shown in a frame", !loaded, framed?.url());
  await framer.waitForTimeout(500);
  check("framing reported", /CSP blocked http:\/\/localhost:5001\/\S* \(frame-ancestors\)/.test(fs.readFileSync(S + "/server.log", "utf8")));
  await b.close();

  // ---- KONTAMA_FRAME_ANCESTORS
  const out = execFileSync("npx", [ "tsx", "-e", `
    import { frameAncestors, contentSecurityPolicy } from "./backend/security-headers";
    const cases = [ undefined, "", "  ", "'self'", "https://dash.example.com", "https://dash.example.com 'self'",
      "*.example.com", "http://192.168.1.10:3000", "https://homarr.local:*", "'none'",
      "https://a.example; script-src *", "https://a.example/path", "'none' 'self'", "'unsafe-inline'", "javascript:" ];
    console.log(JSON.stringify(cases.map(c => frameAncestors(c))));
    console.log(JSON.stringify(contentSecurityPolicy("'self'").split("; ").filter(d => d.startsWith("frame-ancestors"))));
  ` ], { cwd: REPO, encoding: "utf8" }).trim().split("\n").filter(l => l.startsWith("["));
  const got = JSON.parse(out[0]);
  check("unset or empty: none", got.slice(0, 3).every(v => v === "'none'"), got);
  check("valid sources kept", JSON.stringify(got.slice(3, 10)) === JSON.stringify([ "'self'", "https://dash.example.com", "https://dash.example.com 'self'", "*.example.com", "http://192.168.1.10:3000", "https://homarr.local:*", "'none'" ]), got);
  check("injection, paths, odd keywords: none", got.slice(10).every(v => v === "'none'"), got);
  check("used in the policy", JSON.parse(out[1])[0] === "frame-ancestors 'self'", out[1]);

  console.log(fails ? `${fails} FAILED` : "PASS all");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log("FAIL crashed " + e.stack); process.exit(1); });
