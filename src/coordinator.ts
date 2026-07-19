import { TokenBucket } from "./tokenBucket";

const port = Number(process.env.COORD_PORT ?? 4000);
const limit = Number(process.env.L ?? 100);

const bucket = new TokenBucket(limit, limit);

const server = Bun.serve({
  port,
  fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === "/health") {
      return new Response("ok");
    }

    if (url.pathname === "/take" && req.method === "POST") {
      const allowed = bucket.take();
      return Response.json({ allowed });
    }

    return new Response("not found", { status: 404 });
  },
});

console.log(`coordinator listening on ${server.url} with limit ${limit}/s`);
