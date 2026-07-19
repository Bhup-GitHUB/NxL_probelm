# The N×L rate-limiting problem

Run 10 servers that each enforce "100 req/s" and you have not built a
100 req/s limiter. You have built a 1,000 req/s limiter.

This is a small Bun + TypeScript prototype that shows the leak with a naive
per-instance limiter, then fixes it with a single shared coordinator.

## The concept

Each node runs its own token bucket. If you deploy N nodes and a load balancer
spreads traffic across them, every node independently allows up to L req/s, so
your real system-wide limit becomes N×L. The intended limit silently gets
multiplied by the number of instances.

The fixes used in production:

- Shared state in Redis (Stripe runs a Redis Cluster fleet for this).
- Local approximation plus global reconciliation (Envoy pairs a local token
  bucket with a global gRPC rate-limit service).
- A single stateful coordinator (a Cloudflare Durable Object owns the counter).

This prototype implements the third one: a single coordinator that holds one
global token bucket. Because Bun's event loop is single-threaded, the bucket
update is atomic without any locking, which is exactly why one coordinator can
be the source of truth.

## Layout

- `src/tokenBucket.ts` — the token bucket, reused by both the node and the coordinator.
- `src/coordinator.ts` — one global bucket behind `POST /take`.
- `src/node.ts` — an edge node; `MODE=naive` decides locally, `MODE=shared` asks the coordinator.
- `src/loadgen.ts` — fans requests round-robin across the nodes and tallies allowed vs limited.
- `src/demo.ts` — spawns the coordinator and N nodes, runs both modes, prints the comparison.

## Run it

```
bun install
bun run demo
```

Tunables via env: `L` (per-node limit), `N` (node count), `DURATION_MS`,
`WARMUP_MS`, `CONCURRENCY`.

```
L=100 N=5 bun run demo
```

## Sample output

```
intended limit per node: 100/s
nodes: 5

naive (per-instance limits):
  allowed/s              500
  target                 100/s
  leak multiplier        5.0x

shared (single coordinator):
  allowed/s              100
  target                 100/s
  leak multiplier        1.0x
```

Five nodes each honoring "100/s" let 500/s through. The shared coordinator
holds the real limit at 100/s regardless of how many nodes you run.

## Poke at it by hand

```
COORD_PORT=4000 L=5 bun run coordinator
MODE=shared PORT=4001 COORD_URL=http://localhost:4000 bun run node
curl -XPOST localhost:4001/
```

The first five requests return 200, then you get 429 until the bucket refills.
