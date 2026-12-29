// Time for each frame in QuickJS, and one hash over all messages: node packages/api/test/measure-quickjs.ts [frames]
// V8 hides many costs that QuickJS shows. This is the WebAssembly build, so only compare it with itself.
import { createHash } from "node:crypto";
import { join } from "node:path";
import { bundled, fixture, quickJsRealm } from "./bundle-host.ts";
import { shuffled } from "./engine-host.ts";

const count = Number(process.argv[2] ?? 100);
const projects = [
  { name: "title card", entry: join(fixture("title-card"), "src/index.ts"), composition: "TitleCard", frames: 150 },
  { name: "500 moving elements", entry: join(import.meta.dirname, "fixtures/moving/src/index.tsx"), composition: "Moving", frames: 300 },
];
const ms = (value: number) => value.toFixed(2).padStart(7);

for (const { name, entry, composition, frames } of projects) {
  const script = await bundled(entry);
  const all = Array.from({ length: Math.min(count, frames) }, (_, frame) => frame);
  for (const [order, list] of Object.entries({ "in order": all, shuffled: shuffled(all) })) {
    const realm = await quickJsRealm();
    realm.run(`${script}\n;""`);
    await realm.runJobs();
    realm.run(`globalThis.step = () => { const r = bloodVideo.poll(); if (r.status === "waiting") for (const { id } of r.fonts) bloodVideo.settleFont(id, null); else globalThis.result = r; return r.status }; ""`);
    const times: number[] = [];
    const hash = createHash("sha256");
    for (const frame of list) {
      const begin = process.hrtime.bigint();
      realm.run(`bloodVideo.start({ kind: "frame", composition: "${composition}", props: "{}", frame: ${frame} }); ""`);
      let status: string;
      do {
        await realm.runJobs();
        status = realm.run("step()");
      } while (status === "waiting");
      times.push(Number(process.hrtime.bigint() - begin) / 1e6);
      if (status !== "frame") throw new Error(`frame ${frame} ${status}`);
      hash.update(realm.run("result.bytes.join()"));
    }
    realm.dispose();
    const [first, ...later] = times;
    later.sort((a, b) => a - b);
    const at = (part: number) => later[Math.min(later.length - 1, Math.floor(later.length * part))]!;
    console.log(`${name.padEnd(20)} ${order.padEnd(9)} first ${ms(first!)}  median ${ms(at(0.5))}  p95 ${ms(at(0.95))} ms  messages ${hash.digest("hex").slice(0, 16)}`);
  }
}
