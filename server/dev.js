/**
 * Local-only Cadence chat server. No deploy scripts.
 * Run: bun start  →  http://127.0.0.1:8795
 */

import { startServer, HOST, PORT } from "../src/app.js";

const server = startServer({ hostname: HOST, port: PORT });

console.log(`Cadence local chat listening on http://${HOST}:${server.port}`);
