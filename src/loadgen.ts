export interface LoadResult {
  sent: number;
  allowed: number;
  limited: number;
  durationSec: number;
  allowedPerSec: number;
}

interface Tally {
  sent: number;
  allowed: number;
  limited: number;
}

export async function runLoad(
  urls: string[],
  opts: { durationMs: number; warmupMs: number; concurrency: number },
): Promise<LoadResult> {
  let rr = 0;

  async function worker(deadline: number, tally: Tally | null) {
    while (performance.now() < deadline) {
      const url = urls[rr++ % urls.length]!;
      try {
        const res = await fetch(url, { method: "POST" });
        await res.text();
        if (tally) {
          tally.sent++;
          if (res.status === 200) tally.allowed++;
          else tally.limited++;
        }
      } catch {}
    }
  }

  const warmupDeadline = performance.now() + opts.warmupMs;
  await Promise.all(
    Array.from({ length: opts.concurrency }, () => worker(warmupDeadline, null)),
  );

  const tally: Tally = { sent: 0, allowed: 0, limited: 0 };
  const measureDeadline = performance.now() + opts.durationMs;
  await Promise.all(
    Array.from({ length: opts.concurrency }, () => worker(measureDeadline, tally)),
  );

  const durationSec = opts.durationMs / 1000;
  return {
    ...tally,
    durationSec,
    allowedPerSec: tally.allowed / durationSec,
  };
}
