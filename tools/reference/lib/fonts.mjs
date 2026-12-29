/** The four font files, by the family and weight that a page asks for and the name inside the file. */
const FACES = {
  "Poppins 400": "Poppins-Regular",
  "Poppins 700": "Poppins-Bold",
  "PT Serif 400": "PTSerif-Regular",
  "PT Serif 700": "PTSerif-Bold",
};

/**
 * Says what is wrong with the fonts that drew one element's text, or null. The name inside the file
 * matters: without a Bold file, the browser thickens Regular and still reports the same family.
 */
export function fontProblem({ family, weight, fonts }) {
  const asked = `${family.replace(/["']/g, "")} ${weight}`;
  const expected = FACES[asked];
  if (!expected) return `asks for ${asked}, which is not one of our font files`;
  const wrong = fonts.find((font) => !font.isCustomFont || font.postScriptName !== expected);
  return wrong ? `asks for ${asked} but was drawn with ${wrong.postScriptName || wrong.familyName}` : null;
}

/** Fails unless every text node on the page was drawn with the font file that its style asks for. Returns how many it checked. */
export async function checkFonts(page, name) {
  const session = await page.context().newCDPSession(page);
  await session.send("DOM.enable");
  await session.send("CSS.enable");
  const { root } = await session.send("DOM.getDocument", { depth: -1 });
  // The browser reports the fonts of a whole subtree, so ask for each text node on its own.
  const visit = async (node, parent) => {
    if (node.nodeType === 3) {
      const { fonts } = await session.send("CSS.getPlatformFontsForNode", { nodeId: node.nodeId });
      if (fonts.length === 0) return;
      const { computedStyle } = await session.send("CSS.getComputedStyleForNode", { nodeId: parent.nodeId });
      const style = Object.fromEntries(computedStyle.map((entry) => [entry.name, entry.value]));
      const problem = fontProblem({ family: style["font-family"], weight: style["font-weight"], fonts });
      if (problem) throw new Error(`${name}: text "${node.nodeValue.trim()}" ${problem}`);
      checked++;
    }
    for (const child of node.children ?? []) await visit(child, node);
  };
  let checked = 0;
  await visit(root, null);
  await session.detach();
  return checked;
}
