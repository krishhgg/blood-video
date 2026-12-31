// Compares rules.mjs with what Chromium chose for U+FE0F and U+FE0E: node pkg/sysfont/testdata/check_selectors.mjs FILE...
import { readFileSync } from "node:fs";
import { choose, UNSURE } from "./rules.mjs";

for (const path of process.argv.slice(2)) {
  const { text, names, fonts, sets } = JSON.parse(readFileSync(path, "utf8"));
  const known = new Map(fonts.map((font) => [font.file, font]));
  const counts = { right: 0, "no claim": 0, wrong: 0 };
  for (const set of sets) {
    const all = (files) => files.map((file) => known.get(file));
    const match = (pattern) => {
      if (!(pattern in set.answers)) throw new Error(`${path}: the recording has no answer for ${pattern}`);
      return set.answers[pattern] === null ? null : known.get(set.answers[pattern]);
    };
    const system = { match, sorted: all(set.sorted), emoji: all(set.emoji), fonts: all(set.fonts) };
    const project = { poppins: known.get("Poppins-Regular.ttf") };
    for (const { chosen, ...row } of set.rows) {
      [...text].forEach((c, i) => {
        const font = choose({ ...row, text: c }, project, system, (f, one) => f.characters.includes(one));
        const result = font === UNSURE ? "no claim" : font?.name === names[chosen[i]] ? "right" : "wrong";
        counts[result]++;
        if (result === "wrong") console.log(`WRONG | ${set.name} | ${row.family} | ${row.weight} ${row.style} | ${c} ${row.kind ?? "no selector"} | Chromium ${names[chosen[i]]} | rules ${font?.name}`);
      });
    }
  }
  console.log(`${path} | ${Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(", ")}`);
  if (counts.wrong > 0) process.exitCode = 1;
}
