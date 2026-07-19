import { TokenBucket } from "./tokenBucket";

const port = Number(process.env.PORT ?? 4001);
const limit = Number(process.env.L ?? 100);
const mode = process.env.MODE ?? "naive";
const coordUrl = process.env.COORD_URL ?? "http://localhost:4000";

const local = new TokenBucket(limit, limit);

async function allow(): Promise<boolean> {
  if (mode === "shared") {
    const res = await fetch(`${coordUrl}/take`, { method: "POST" });
    const body = (await res.json()) as { allowed: boolean };
    return body.allowed;
  }
  return local.take();
}

const server = Bun.serve({
  port,
  async fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === "/health") {
      return new Response("ok");
    }

    const ok = await allow();
    if (ok) {
      return new Response("allowed");
    }
    return new Response("rate limited", { status: 429 });
  },
});

console.log(`node ${server.url} mode=${mode} limit=${limit}/s`);
