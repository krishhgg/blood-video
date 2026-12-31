// Runs inside the page. Must stay self-contained: Playwright sends its source text.
export function measure() {
  const root = document.getElementById("root");
  const elements = [root, ...root.querySelectorAll("*")].filter((el) => el.tagName !== "BR");
  const origin = root.getBoundingClientRect();
  const rect = (r) => ({ x: r.x - origin.x, y: r.y - origin.y, width: r.width, height: r.height });
  const pathOf = (el) => {
    const parts = [];
    for (let at = el; at !== root; at = at.parentElement) parts.unshift([...at.parentElement.children].indexOf(at));
    return ["root", ...parts].join(".");
  };
  const px = (value) => Number.parseFloat(value);

  // Boxes as painted, transforms included: the upright rectangle around each one.
  const painted = elements.map((el) => rect(el.getBoundingClientRect()));
  const styles = elements.map((el) => {
    const s = getComputedStyle(el);
    return { transform: s.transform, transformOrigin: s.transformOrigin };
  });

  // Transforms do not affect layout. Everything below is measured with them off.
  const saved = elements.map((el) => [el.style.getPropertyValue("transform"), el.style.getPropertyPriority("transform")]);
  for (const el of elements) el.style.setProperty("transform", "none", "important");

  // The same for a path that moves an element.
  const paths = elements.map((el) => el.style.offsetPath);
  for (const el of elements) if (el.style.offsetPath) el.style.offsetPath = "none";

  const context = document.createElement("canvas").getContext("2d");
  const segmenter = new Intl.Segmenter("en", { granularity: "grapheme" });

  const textRuns = (el) => {
    const s = getComputedStyle(el);
    const runs = [];
    [...el.childNodes].forEach((node, nodeIndex) => {
      if (node.nodeType !== Node.TEXT_NODE) return;
      const glyphs = [];
      for (const { segment, index } of segmenter.segment(node.data)) {
        const range = document.createRange();
        range.setStart(node, index);
        range.setEnd(node, index + segment.length);
        // Collapsed white space has no rectangle, and a space at a wrap has only empty ones. Neither is drawn.
        const drawn = [...range.getClientRects()].filter((r) => r.width > 0);
        if (drawn.length > 1) throw new Error(`"${segment}" has ${drawn.length} rectangles`);
        if (drawn.length === 1) glyphs.push({ index, text: segment, ...rect(drawn[0]) });
      }
      if (glyphs.length === 0) return;

      context.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
      const metrics = context.measureText("x");
      const lines = [];
      for (const { y, height, ...glyph } of glyphs) {
        let line = lines.at(-1);
        if (!line || line.y !== y) {
          line = { x: 0, y, width: 0, height, baseline: y + metrics.fontBoundingBoxAscent, text: "", glyphs: [] };
          lines.push(line);
        }
        line.text += glyph.text;
        line.glyphs.push(glyph);
      }
      for (const line of lines) {
        const left = Math.min(...line.glyphs.map((g) => g.x));
        const right = Math.max(...line.glyphs.map((g) => g.x + g.width));
        line.x = left;
        line.width = right - left;
      }
      runs.push({
        node: nodeIndex,
        font: {
          family: s.fontFamily,
          weight: s.fontWeight,
          size: px(s.fontSize),
          lineHeight: s.lineHeight === "normal" ? "normal" : px(s.lineHeight),
          letterSpacing: s.letterSpacing === "normal" ? 0 : px(s.letterSpacing),
          kerning: s.fontKerning,
          ascent: metrics.fontBoundingBoxAscent,
          descent: metrics.fontBoundingBoxDescent,
        },
        lines,
      });
    });
    return runs;
  };

  const result = elements.map((el, i) => {
    const s = getComputedStyle(el);
    const sides = (name, suffix = "") => ["top", "right", "bottom", "left"].map((k) => px(s.getPropertyValue(`${name}-${k}${suffix}`)));
    const entry = {
      path: pathOf(el),
      tag: el.tagName.toLowerCase(),
      display: s.display,
      box: rect(el.getBoundingClientRect()),
      padding: sides("padding"),
      border: sides("border", "-width"),
    };
    if (s.display === "inline") entry.fragments = [...el.getClientRects()].map(rect);
    if (styles[i].transform !== "none") Object.assign(entry, styles[i]);
    if (JSON.stringify(painted[i]) !== JSON.stringify(entry.box)) entry.paintedBounds = painted[i];
    const text = textRuns(el);
    if (text.length > 0) entry.text = text;
    return entry;
  });

  elements.forEach((el, i) => {
    if (paths[i]) el.style.offsetPath = paths[i];
    el.style.removeProperty("transform");
    if (saved[i][0]) el.style.setProperty("transform", ...saved[i]);
  });
  return result;
}
