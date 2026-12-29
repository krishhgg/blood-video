// Time for each frame and message sizes: node packages/api/test/measure.ts
// The bundles run in a V8 context without Node's globals. Only start(), promise jobs and poll() are timed.
import { join } from "node:path";
import { cpus } from "node:os";
import { createContext, runInContext } from "node:vm";
import type { Engine } from "../src/engine.ts";
import { bundled, fixture } from "./bundle-host.ts";

const { setImmediate } = globalThis;
const ROUNDS = 10;
const projects = [
  { name: "title card", entry: join(fixture("title-card"), "src/index.ts"), composition: "TitleCard", frames: 150 },
  { name: "500 moving elements", entry: join(import.meta.dirname, "fixtures/moving/src/index.tsx"), composition: "Moving", frames: 300 },
];
const at = (sorted: number[], part: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))]!;
const ms = (value: number) => value.toFixed(3);

console.log(`Node ${process.version}, ${cpus()[0]?.model}`);
for (const { name, entry, composition, frames } of projects) {
  const script = await bundled(entry);
  const first: number[] = [];
  const later: number[] = [];
  const sizes: number[] = [];
  for (let round = 0; round < ROUNDS; round++) {
    const context = createContext(Object.create(null));
    runInContext(script, context);
    const engine = runInContext("bloodVideo", context) as Engine;
    for (let frame = 0; frame < frames; frame++) {
      const begin = process.hrtime.bigint();
      engine.start({ kind: "frame", composition, props: "{}", frame });
      let result = engine.poll();
      while (result.status === "waiting") {
        for (const { id } of result.fonts) engine.settleFont(id, null);
        await new Promise<void>((resolve) => void setImmediate(resolve));
        result = engine.poll();
      }
      const spent = Number(process.hrtime.bigint() - begin) / 1e6;
      if (result.status !== "frame" || result.diagnostics.length > 0) throw new Error(JSON.stringify(result));
      // The first round warms up the shared parts of Node.
      if (round > 0) (frame === 0 ? first : later).push(spent);
      if (round === 0) sizes.push(result.bytes.length);
    }
  }
  first.sort((a, b) => a - b);
  later.sort((a, b) => a - b);
  const [firstSize, ...rest] = sizes;
  rest.sort((a, b) => a - b);
  console.log(`${name}: ${ROUNDS - 1} runs of ${frames} frames`);
  console.log(`  first frame ${ms(at(first, 0.5))} ms (median), ${firstSize} bytes`);
  console.log(`  later frames ${ms(at(later, 0.5))} ms (median), ${ms(later.reduce((a, b) => a + b, 0) / later.length)} (mean), ${ms(at(later, 0.95))} (95th percentile), ${ms(later.at(-1)!)} (slowest)`);
  console.log(`  later messages ${at(rest, 0.5)} bytes (median), ${rest.at(-1)} (largest)`);
}
