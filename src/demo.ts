import { runLoad, type LoadResult } from "./loadgen";
import type { Subprocess } from "bun";

const L = Number(process.env.L ?? 100);
const N = Number(process.env.N ?? 5);
const durationMs = Number(process.env.DURATION_MS ?? 2000);
const warmupMs = Number(process.env.WARMUP_MS ?? 1000);
const concurrency = Number(process.env.CONCURRENCY ?? 40);
const coordPort = 4000;
const coordUrl = `http://localhost:${coordPort}`;

function spawnProc(env: Record<string, string>, entry: string): Subprocess {
  return Bun.spawn(["bun", "run", entry], {
    env: { ...process.env, ...env },
    stdout: "ignore",
    stderr: "ignore",
  });
}

async function waitHealthy(url: string, timeoutMs = 5000) {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    try {
      const res = await fetch(`${url}/health`);
      if (res.ok) {
        await res.text();
        return;
      }
    } catch {}
    await Bun.sleep(50);
  }
  throw new Error(`timed out waiting for ${url}`);
}

async function runMode(mode: string, basePort: number): Promise<LoadResult> {
  const nodes: Subprocess[] = [];
  const urls: string[] = [];

  for (let i = 0; i < N; i++) {
    const port = basePort + i;
    urls.push(`http://localhost:${port}`);
    nodes.push(
      spawnProc(
        { PORT: String(port), MODE: mode, L: String(L), COORD_URL: coordUrl },
        "src/node.ts",
      ),
    );
  }

  await Promise.all(urls.map((u) => waitHealthy(u)));
  const result = await runLoad(urls, { durationMs, warmupMs, concurrency });
  for (const n of nodes) n.kill();
  return result;
}

function row(label: string, value: string) {
  console.log(`  ${label.padEnd(22)} ${value}`);
}

const coordinator = spawnProc({ COORD_PORT: String(coordPort), L: String(L) }, "src/coordinator.ts");
await waitHealthy(coordUrl);

const naive = await runMode("naive", 4001);
const shared = await runMode("shared", 5001);

coordinator.kill();

console.log("");
console.log(`intended limit per node: ${L}/s`);
console.log(`nodes: ${N}`);
console.log("");
console.log("naive (per-instance limits):");
row("allowed/s", naive.allowedPerSec.toFixed(0));
row("target", `${L}/s`);
row("leak multiplier", `${(naive.allowedPerSec / L).toFixed(1)}x`);
console.log("");
console.log("shared (single coordinator):");
row("allowed/s", shared.allowedPerSec.toFixed(0));
row("target", `${L}/s`);
row("leak multiplier", `${(shared.allowedPerSec / L).toFixed(1)}x`);
console.log("");
