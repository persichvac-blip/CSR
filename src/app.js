/**
 * HTTP app: demo page, embed chat, API, static assets.
 */

import { readFileSync, existsSync } from "node:fs";
import { join, dirname, extname } from "node:path";
import { fileURLToPath } from "node:url";
import {
  processMessage,
  getCompany,
  validateLead,
  storeLead,
  validateBooking,
} from "./engine.js";
import { HOST, PORT } from "./config.js";
import { MAX_JSON_BYTES } from "./leads.js";
import { submitBooking } from "./booking.js";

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
  return `*{box-sizing:border-box}html,body{margin:0;padding:0;font-family:"Trebuchet MS","Segoe UI",sans-serif;background:#f4f8fb;color:#17324d}
:root{--brand:#00bfff;--brand-mid:#1769aa;--brand-ink:#17324d;--ink:#17324d;--muted:#4a6070;--panel:#fff;--line:#cfe0ea}
a{color:var(--brand-mid)}
.shell{min-height:100vh;display:flex;flex-direction:column;background:linear-gradient(180deg,#eaf7ff 0%,#f4f8fb 40%,#f4f8fb 100%)}
.top{display:flex;align-items:center;gap:12px;padding:14px 18px;background:linear-gradient(120deg,#dff4ff,#fff 50%,#e8f4fc);border-bottom:1px solid var(--line)}
.mono{width:42px;height:42px;border-radius:10px;background:var(--brand);color:#00344d;display:grid;place-items:center;font-weight:700;letter-spacing:.02em;font-size:18px;flex-shrink:0}
.brand{font-size:1.2rem;font-weight:700;line-height:1.2;color:var(--brand-ink)}
.brand span{display:block;font-size:.85rem;font-weight:600;color:var(--brand-mid)}
.main{flex:1;display:flex;flex-direction:column;max-width:720px;width:100%;margin:0 auto;padding:16px;min-height:0}
.chat{flex:1;display:flex;flex-direction:column;gap:10px;overflow-y:auto;padding:8px 4px 16px;min-height:240px}
.msg{max-width:85%;padding:10px 12px;line-height:1.45;font-size:.98rem;white-space:pre-wrap;word-break:break-word;border-radius:4px}
.msg.cadence{align-self:flex-start;background:#e9f8ff;border-left:3px solid var(--brand);color:var(--brand-ink)}
.msg.customer{align-self:flex-end;background:#fff;border:1px solid var(--line);color:var(--brand-ink)}
.composer{display:flex;gap:8px;padding:10px 0 4px;border-top:1px solid var(--line)}
.composer input{flex:1;border:1px solid var(--line);border-radius:8px;padding:12px 14px;font:inherit;color:var(--brand-ink);min-height:44px}
.composer button{background:var(--brand-mid);color:#fff;border:0;border-radius:8px;padding:12px 16px;font:inherit;font-weight:700;cursor:pointer;min-height:44px}
.composer button:hover{background:#125890}
.hint{font-size:.85rem;color:var(--muted);padding:0 2px 8px}
.footer-note{font-size:.8rem;color:var(--muted);padding:8px 2px 0}
.demo-note{padding:10px 18px;font-size:.9rem;color:#fff;background:var(--brand-ink);border-bottom:1px solid var(--line);font-weight:600;letter-spacing:.02em}
.actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.actions a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:10px 14px;border-radius:8px;text-decoration:none;font-weight:700;font-size:.92rem}
.actions a.phone{background:var(--brand);color:#00344d}
.actions a.schedule,.actions a.link{background:var(--brand-mid);color:#fff}
@media (max-width:420px){
  .main{padding:10px}
  .msg{max-width:95%}
  .composer{flex-wrap:wrap}
  .composer button{width:100%}
  .top{padding:12px}
  .brand{font-size:1.05rem}
}
`;
}

function chatPage({ embed = false } = {}) {
  const company = getCompany();
  const title = embed
    ? `Chat with ${company.displayName} at ${company.shortName}`
    : `${company.displayName} — ${company.shortName} (local demo)`;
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
    <div class="brand">${company.displayName}<span>${company.shortName}</span></div>
  </header>
  ${
    embed
      ? ""
      : `<div class="demo-note">LOCAL DEMO ONLY — not on persichvac.com. Load <code>/widget.js</code> to try the floating bubble.</div>`
  }
  <main class="main">
    <div class="hint">Ask about hours, memberships, Schedule Now, or a callback.</div>
    <div id="chat" class="chat" role="log" aria-live="polite" aria-relevant="additions"></div>
    <form class="composer" id="form">
      <label class="visually-hidden" for="msg" style="position:absolute;left:-9999px">Message</label>
      <input id="msg" name="msg" autocomplete="off" placeholder="Type a message…"/>
      <button type="submit">Send</button>
    </form>
    <p class="footer-note">Emergencies: call ${company.phone}. Repair prices are not quoted in chat.</p>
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
        if (action.type === "schedule") {
          a.addEventListener("click", (ev) => {
            ev.preventDefault();
            add("customer", "Schedule Now");
            send("Schedule Now");
          });
        } else if (action.type === "link") {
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

  send("").catch(() => add("cadence", "Hi — I'm temporarily unavailable. Please call ${company.phone}."));

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    add("customer", text);
    input.value = "";
    send(text);
  });

  window.addEventListener("message", (e) => {
    if (e && e.data && e.data.type === "cadence-focus") {
      input.focus();
    }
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

function emptySession() {
  return {
    leadStep: null,
    leadName: null,
    leadPhone: null,
    leadAddress: null,
    bookingStep: null,
    bookingName: null,
    bookingPhone: null,
    bookingAddress: null,
    bookingIssue: null,
    bookingWindows: null,
    bookingEmail: null,
    bookingOptions: null,
  };
}

function persistSession(result) {
  return {
    leadStep: result.session.leadStep ?? null,
    leadName: result.session.leadName ?? null,
    leadPhone: result.session.leadPhone ?? null,
    leadAddress: result.session.leadAddress ?? null,
    bookingStep: result.session.bookingStep ?? null,
    bookingName: result.session.bookingName ?? null,
    bookingPhone: result.session.bookingPhone ?? null,
    bookingAddress: result.session.bookingAddress ?? null,
    bookingIssue: result.session.bookingIssue ?? null,
    bookingWindows: result.session.bookingWindows ?? null,
    bookingEmail: result.session.bookingEmail ?? null,
    bookingOptions: result.session.bookingOptions ?? null,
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
  const prev = sessions.get(id) || emptySession();
  const message = body.message ?? "";
  const result = await processMessage(message, prev);
  sessions.set(id, persistSession(result));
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

async function handleBooking(req) {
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
  const result = validateBooking(body);
  if (!result.ok) {
    return Response.json(
      { ok: false, fields: result.fields },
      { status: result.status || 400 },
    );
  }
  const { result: adapterResult } = await submitBooking(result.booking, {
    selectedOption: body.selectedOption || null,
  });
  let reply =
    "Thanks — the team is lining up a time and will confirm with you. If you need someone sooner, call (605) 531-0945.";
  if (adapterResult.status === "fallback") {
    reply =
      "Thanks — someone from Persic Heating & Air will follow up. If you need someone sooner, call (605) 531-0945.";
  } else if (adapterResult.status === "confirmed" && adapterResult.confirmedTime) {
    reply = `You're set for ${adapterResult.confirmedTime}. If you need to change it, call (605) 531-0945.`;
  } else if (
    adapterResult.status === "options" &&
    Array.isArray(adapterResult.options) &&
    adapterResult.options.length
  ) {
    const lines = adapterResult.options
      .slice(0, 3)
      .map((opt, i) => `${i + 1}) ${opt}`);
    reply =
      `Here are a few open times:\n${lines.join("\n")}\n` +
      `Which works best? Reply with 1, 2, or 3, or type the time.`;
  }
  return Response.json({
    ok: true,
    status: adapterResult.status,
    options: adapterResult.options || null,
    confirmedTime: adapterResult.confirmedTime || null,
    reply,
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
    if (req.method === "POST" && path === "/api/booking") {
      return handleBooking(req);
    }
    if (req.method === "GET" && path === "/api/booking") {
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
