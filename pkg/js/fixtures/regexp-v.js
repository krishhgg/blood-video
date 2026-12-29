// Regular expressions of one and two punctuation characters, inside and outside of [...], with and without the flag v.
// Each line of the result is one character and one set of flags. It has one entry for each shape: "E" if the expression is a
// SyntaxError, else what it finds in each text, as position+length, or "-".
// `node pkg/js/fixtures/regexp-v.js > pkg/js/fixtures/regexp-v.v8.txt` writes what V8 gives. That file came from Node 22.24.0.
const shapes = [
  (c) => c, (c) => c + c, (c) => `[${c}]`, (c) => `[${c}${c}]`, (c) => `[a${c}${c}b]`, (c) => `a${c}b`, (c) => `(${c})`,
  (c) => `(?<=${c})b`, (c) => `\\${c}`, (c) => `[\\${c}]`, (c) => `[^${c}${c}]`, (c) => `${c}+`, (c) => `x${c}${c}{2}`,
];
const find = (source, flags) => {
  let expression;
  try {
    expression = new RegExp(source, flags);
  } catch {
    return "E";
  }
  return ["a", "ab", source, `x${source}${source}`, "a&&b--b||"].map((text) => {
    const found = expression.exec(text);
    return found ? `${found.index}+${found[0].length}` : "-";
  }).join(" ");
};
const lines = [];
for (const c of "&!#$%*+,.:;<=>?@^`~()[]{}/-|\\_\"'") {
  for (const flags of ["", "u", "v", "vi"]) lines.push(`${c} ${flags}: ${shapes.map((shape) => find(shape(c), flags)).join(", ")}`);
}
if (typeof bloodVideo === "undefined") console.log(lines.join("\n"));
else bloodVideo.onFrame((at) => Uint8Array.from(lines[at] ?? "", (c) => c.charCodeAt(0)));
