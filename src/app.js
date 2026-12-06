/**
 * HTTP app: demo page, embed chat, API, static assets.
 */

import { readFileSync, existsSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import { processMessage, getCompany, validateLead, storeLead } from "./engine.js";
import { HOST, PORT } from "./config.js";
import { MAX_JSON_BYTES } from "./leads.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const PUBLIC = join(ROOT, "public");

const MIME = {
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

const sessions = new Map();

function sessionKey(req, body) {
  return (
    body?.sessionId ||
    req.headers.get("x-cadence-session") ||
    crypto.randomUUID()
  );
}

function styles() {
  return `*{box-sizing:border-box}html,body{margin:0;padding:0;font-family:"Trebuchet MS","Segoe UI",sans-serif;background:#f4f8fb;color:#123}
:root{--brand:#00bfff;--brand-dark:#0099cc;--ink:#123;--muted:#5a6b7a;--panel:#fff;--line:#d7e6ef}
a{color:var(--brand-dark)}
.shell{min-height:100vh;display:flex;flex-direction:column}
.top{display:flex;align-items:center;gap:12px;padding:14px 18px;background:linear-gradient(120deg,#e8f7ff,#fff 55%,#dff4ff);border-bottom:1px solid var(--line)}
.mono{width:42px;height:42px;border-radius:10px;background:var(--brand);color:#fff;display:grid;place-items:center;font-weight:700;letter-spacing:.02em;font-size:16px;flex-shrink:0}
.brand{font-size:1.15rem;font-weight:700;line-height:1.2}
.brand span{display:block;font-size:.8rem;font-weight:500;color:var(--muted)}
.main{flex:1;display:flex;flex-direction:column;max-width:720px;width:100%;margin:0 auto;padding:16px}
.chat{flex:1;display:flex;flex-direction:column;gap:10px;overflow-y:auto;padding:8px 4px 16px;min-height:320px}
.msg{max-width:85%;padding:10px 12px;line-height:1.45;font-size:.98rem;white-space:pre-wrap;word-break:break-word}
.msg.cadence{align-self:flex-start;background:#e9f8ff;border-left:3px solid var(--brand)}
.msg.customer{align-self:flex-end;background:#fff;border:1px solid var(--line)}
.composer{display:flex;gap:8px;padding:10px 0 4px;border-top:1px solid var(--line)}
.composer input{flex:1;border:1px solid var(--line);border-radius:8px;padding:12px 14px;font:inherit}
.composer button{background:var(--brand);color:#fff;border:0;border-radius:8px;padding:12px 16px;font:inherit;font-weight:600;cursor:pointer}
.composer button:hover{background:var(--brand-dark)}
.hint{font-size:.85rem;color:var(--muted);padding:0 2px 8px}
.demo-note{padding:10px 18px;font-size:.9rem;color:var(--muted);background:#fff;border-bottom:1px solid var(--line)}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
.actions a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 14px;border-radius:8px;text-decoration:none;font-weight:600;font-size:.92rem;background:var(--brand);color:#00344d}
.actions a.schedule,.actions a.link{background:#1769aa;color:#fff}
.actions a.phone{background:var(--brand);color:#00344d}
@media (max-width:420px){.main{padding:10px}.msg{max-width:95%}.composer{flex-wrap:wrap}.composer button{width:100%}}
`;
}

function chatPage({ embed = false } = {}) {
  const company = getCompany();
  const title = embed
    ? `Chat with ${company.displayName} at ${company.shortName}`
    : `${company.shortName} — ${company.displayName}`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${title}</title>
<style>${styles()}</style>
</head>
<body>
<div class="shell">
  <header class="top">
    <div class="mono" aria-hidden="true">C</div>
    <div class="brand">${company.displayName}<span>${company.shortName} · Home. Comfort. Quality. Local.</span></div>
  </header>
  ${
    embed
      ? ""
      : `<div class="demo-note">LOCAL DEMO ONLY — not on persichvac.com. Widget embed: load <code>/widget.js</code>. Schedule Now URL is a placeholder until Kevin sets it.</div>`
  }
  <main class="main">
    <div class="hint">Ask about hours, memberships, Schedule Now, or a callback. Emergencies: call ${company.phone}. Repair prices are not quoted in chat.</div>
    <div id="chat" class="chat" role="log" aria-live="polite"></div>
    <form class="composer" id="form">
      <label class="visually-hidden" for="msg" style="position:absolute;left:-9999px">Message</label>
      <input id="msg" name="msg" autocomplete="off" placeholder="Type a message…"/>
      <button type="submit">Send</button>
    </form>
  </main>
</div>
<script>
(() => {
  const chat = document.getElementById("chat");
  const form = document.getElementById("form");
  const input = document.getElementById("msg");
  let sessionId = crypto.randomUUID();

  function add(role, text, actions) {
    const el = document.createElement("div");
    el.className = "msg " + (role === "customer" ? "customer" : "cadence");
    el.textContent = text;
    if (actions && actions.length) {
      const row = document.createElement("div");
      row.className = "actions";
      for (const action of actions) {
        const a = document.createElement("a");
        a.href = action.href || "#";
        a.textContent = action.label || action.type;
        a.className = action.type || "link";
        if (action.type === "schedule" || action.type === "link") {
          a.target = "_blank";
          a.rel = "noopener noreferrer";
        }
        row.appendChild(a);
      }
      el.appendChild(row);
    }
    chat.appendChild(el);
    chat.scrollTop = chat.scrollHeight;
  }

  async function send(text) {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json", "x-cadence-session": sessionId },
      body: JSON.stringify({ message: text, sessionId })
    });
    const data = await res.json();
    if (data.sessionId) sessionId = data.sessionId;
    add("cadence", data.reply || "", data.actions || []);
  }

  // Opening greeting
  send("").catch(() => add("cadence", "Hi — I'm temporarily unavailable. Please call ${company.phone}."));

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    add("customer", text);
    input.value = "";
    send(text);
  });
})();
</script>
</body>
</html>`;
}

function demoPage() {
  return chatPage({ embed: false });
}

function embedPage() {
  return chatPage({ embed: true });
}

function emptyLeadSession() {
  return {
    leadStep: null,
    leadName: null,
    leadPhone: null,
    leadAddress: null,
  };
}

async function handleChat(req) {
  let body = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const id = sessionKey(req, body);
  const prev = sessions.get(id) || emptyLeadSession();
  const message = body.message ?? "";
  const result = processMessage(message, prev);
  sessions.set(id, {
    leadStep: result.session.leadStep ?? null,
    leadName: result.session.leadName ?? null,
    leadPhone: result.session.leadPhone ?? null,
    leadAddress: result.session.leadAddress ?? null,
  });
  return Response.json({
    reply: result.reply,
    sessionId: id,
    actions: result.actions || [],
  });
}

async function handleLead(req) {
  const raw = await req.text();
  if (!raw || !raw.trim()) {
    return Response.json({ ok: false, fields: ["body"] }, { status: 400 });
  }
  if (raw.length > MAX_JSON_BYTES) {
    return Response.json({ ok: false, fields: ["body"] }, { status: 400 });
  }
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, fields: ["body"] }, { status: 400 });
  }
  const result = validateLead(body);
  if (!result.ok) {
    return Response.json(
      { ok: false, fields: result.fields },
      { status: result.status || 400 },
    );
  }
  storeLead(result.lead);
  return Response.json({
    ok: true,
    reply:
      "Thanks — someone from Persic Heating & Air will follow up. If you need someone sooner, call (605) 531-0945 or use Schedule Now.",
  });
}

function staticFile(pathname) {
  const rel = pathname.replace(/^\/+/, "");
  const filePath = join(PUBLIC, rel);
  if (!filePath.startsWith(PUBLIC) || !existsSync(filePath)) return null;
  const data = readFileSync(filePath);
  const type = MIME[extname(filePath)] || "application/octet-stream";
  return new Response(data, { headers: { "content-type": type } });
}

export function createHandler() {
  return async function handler(req) {
    const url = new URL(req.url);
    const path = url.pathname;

    if (req.method === "GET" && (path === "/" || path === "/demo")) {
      return new Response(demoPage(), {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    if (req.method === "GET" && (path === "/embed" || path === "/embed/")) {
      return new Response(embedPage(), {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
    if (req.method === "POST" && path === "/api/chat") {
      return handleChat(req);
    }
    if (req.method === "POST" && path === "/api/lead") {
      return handleLead(req);
    }
    if (req.method === "GET" && path === "/api/lead") {
      return new Response("Not found", { status: 404 });
    }
    if (req.method === "GET" && path === "/widget.js") {
      const file = staticFile("/widget.js");
      if (file) return file;
    }
    if (req.method === "GET" && path.startsWith("/public/")) {
      const file = staticFile(path.slice("/public".length));
      if (file) return file;
    }
    if (req.method === "GET") {
      const file = staticFile(path);
      if (file) return file;
    }
    return new Response("Not found", { status: 404 });
  };
}

export function startServer(opts = {}) {
  const port = opts.port ?? PORT;
  const hostname = opts.hostname ?? HOST;
  const handler = createHandler();
  const server = Bun.serve({
    port,
    hostname,
    fetch: handler,
  });
  return server;
}

export { HOST, PORT };
