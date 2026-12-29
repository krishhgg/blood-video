// Builds the scene, React and the reconciler into one classic script, ../bundles/scene500.js,
// the check that frames do not depend on history, and the two cost-splitting variants and other scene sizes into ../out/.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

const bundle = (entry, outfile, define = {}) =>
  build({
    entryPoints: [here(entry)],
    outfile: here(outfile),
    bundle: true,
    format: "iife",
    target: "es2023",
    jsx: "automatic",
    minify: true,
    legalComments: "eof",
    define: { "process.env.NODE_ENV": '"production"', CARDS: "124", ...define },
  });

await bundle("main.jsx", "../bundles/scene500.js");
await bundle("main.jsx", "../out/scene100.js", { CARDS: "24" });
await bundle("main.jsx", "../out/scene2000.js", { CARDS: "499" });
await bundle("order-check.jsx", "../bundles/order-check.js");
await bundle("parts.jsx", "../out/animation.js", { PART: '"animation"' });
await bundle("parts.jsx", "../out/react.js", { PART: '"react"' });
