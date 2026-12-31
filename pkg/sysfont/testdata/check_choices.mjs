// Compares rules.mjs with what Chromium chose: node pkg/sysfont/testdata/check_choices.mjs FILE...
import { readFileSync } from "node:fs";
import { chooseAll, isChosen, isVariable, UNSURE } from "./rules.mjs";

let wrong = 0;
for (const file of process.argv.slice(2)) {
  const { fonts: all, answers, sorted, emoji, project, characters, choices } = JSON.parse(readFileSync(file, "utf8"));
  const match = (pattern) => {
    if (!(pattern in answers)) throw new Error(`${file}: the recording has no answer for ${pattern}`);
    return answers[pattern];
  };
  const has = (font, c) => characters[`${font.file} ${font.index}`].includes(c);
  // A row is usual if it is in the first part of questions.mjs, or if its weight is one of the nine that CSS has names for.
  const counts = { "usual, names": {}, "usual, characters": {}, "odd weights, names": {}, "odd weights, characters": {} };
  for (const q of choices) {
    const fonts = chooseAll(q, project, { match, sorted, emoji, fonts: all }, has);
    // Chromium can give a text the font of another text on the page. `alone` is its choice without other text.
    const result = fonts === UNSURE ? "no claim"
      : isChosen(fonts, q.chosen) ? (fonts.some(isVariable) ? "right, by family only" : "right")
      : q.alone !== undefined && isChosen(fonts, q.alone) ? "right only alone" : "WRONG";
    const count = counts[`${q.usual || q.weight % 100 === 0 ? "usual" : "odd weights"}, ${q.text === "Hamburg" ? "names" : "characters"}`];
    count[result] = (count[result] ?? 0) + 1;
    if (result === "WRONG") wrong++;
    if (result === "WRONG" || result === "right only alone") {
      const names = (list) => list.map((f) => f.name).join(" + ") || "nothing";
      console.log(`${result} | ${q.family || "(none)"} | ${q.weight} ${q.style} | ${q.text} | Chromium ${names(q.chosen)} | rules ${names(fonts)}`);
    }
  }
  for (const [part, count] of Object.entries(counts)) console.log(`${file} | ${part}: ${Object.entries(count).map(([k, n]) => `${n} ${k}`).join(", ")}`);
}
process.exitCode = wrong === 0 ? 0 : 1;
