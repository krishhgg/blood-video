// Finds the lines of text on a page, from the browser's own rectangles. The rule for everything here: a character
// that is not certainly invisible counts. If it has no usable rectangle, it is `unplaced`, and the judge compares nothing.

/** False only for what never draws by itself: spaces, joiners, and marks that turn or shape other characters. */
const DRAWS = /[^\p{White_Space}\p{Default_Ignorable_Code_Point}]/u;

/**
 * Runs in the page. Returns the rectangle of every character of every text on it, in drawing size:
 * { characters: [[block, isSpace, opacity, x, y, width, height]], unplaced }. `block` is the number of the box whose lines
 * the text belongs to. `unplaced` counts text that is on the page and has no rectangle that a script can read.
 */
export function readCharacters(document) {
  const view = document.defaultView;
  const blocks = new Map();
  const split = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  /** 0 if nothing of the element can be seen, whatever its size. */
  const opacityOf = (element, part) => {
    const own = view.getComputedStyle(element, part);
    if (own.visibility !== "visible" || own.display === "none") return 0;
    let opacity = part ? Number(own.opacity) : 1;
    for (let e = element; e && opacity > 0; e = e.parentElement) {
      const style = view.getComputedStyle(e);
      if (style.display === "none") return 0;
      if (style.display !== "contents") opacity *= Number(style.opacity); // Without a box, opacity does nothing.
    }
    return opacity;
  };
  const blockOf = (element) => {
    let block = element;
    while (block.parentElement && /^(inline|contents)$/.test(view.getComputedStyle(block).display)) block = block.parentElement;
    if (!blocks.has(block)) blocks.set(block, blocks.size);
    return blocks.get(block);
  };
  const characters = [];
  let unplaced = 0;

  const texts = document.createTreeWalker(document.documentElement, view.NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const parent = node.parentElement;
    const opacity = DRAWS.test(node.data) ? opacityOf(parent) : 0;
    if (opacity === 0) continue;
    const block = blockOf(parent);
    const range = document.createRange();
    for (const { segment, index } of split.segment(node.data)) {
      range.setStart(node, index);
      range.setEnd(node, index + segment.length);
      const draws = DRAWS.test(segment);
      const { x, y, width, height } = range.getBoundingClientRect();
      if (width > 0 && height > 0) characters.push([block, draws ? 0 : 1, opacity, x, y, width, height]);
      // Without width and height at the same time, the text is not laid out, or its size is 0. An accent alone has a height.
      else if (draws && (width > 0 || height > 0)) unplaced++;
    }
  }

  // Text that is not in a text node, whatever the size of its element.
  for (const element of document.querySelectorAll("*")) {
    if (opacityOf(element) > 0 && (/^(INPUT|TEXTAREA|SELECT|METER|PROGRESS|IFRAME|FRAME|OBJECT|EMBED)$/.test(element.tagName) || element.tagName.includes("-") || element.shadowRoot)) unplaced++;
    const { display, listStyleType } = view.getComputedStyle(element);
    const isItem = display.includes("list-item");
    if (isItem && !/^(none|disc|circle|square)$/.test(listStyleType) && opacityOf(element) > 0) unplaced++;
    for (const part of isItem ? ["::before", "::after", "::marker"] : ["::before", "::after"]) {
      const { content } = view.getComputedStyle(element, part);
      if (/^(none|normal|)$/.test(content)) continue;
      const strings = content.match(/"(?:[^"\\]|\\.)*"/g) ?? [];
      const hasText = strings.some((s) => DRAWS.test(s.slice(1, -1))) || /\b(counters?|attr)\(|\b(open|close)-quote\b/.test(content.replace(/"(?:[^"\\]|\\.)*"/g, ""));
      if (hasText && opacityOf(element, part) > 0) unplaced++;
    }
  }
  return { characters, unplaced };
}

/**
 * Puts the characters of one frame together to lines, cut at the edges of the picture:
 * { characters, lines: [{ characters, width, height, box, isFaint, isCut }] }. `width` is the sum of the widths of the
 * characters and `height` that of the tallest, so that a box that is too large shows. Every character counts of which any part is in
 * the picture. `characters` counts the unplaced ones too, so they are missing in the lines.
 */
export function textLines({ characters, unplaced }, width, height) {
  const lines = [];
  let line;
  let last;
  for (const [block, isSpace, opacity, x, y, w, h] of characters) {
    const overlap = last ? Math.min(last.y + last.h, y + h) - Math.max(last.y, y) : 0;
    const goesOn = last && last.block === block && overlap >= Math.min(last.h, h) / 2 && x >= last.x + last.w - h / 2 && x <= last.x + last.w + h;
    if (!goesOn) lines.push((line = []));
    last = { block, x, y, w, h };
    const [left, top, right, bottom] = [Math.max(0, x), Math.max(0, y), Math.min(width, x + w), Math.min(height, y + h)];
    if (right > left && bottom > top) line.push({ isSpace, opacity, left, top, right, bottom, isCut: right - left < w || bottom - top < h });
  }
  const found = lines.flatMap((all) => {
    // Spaces at the ends of a line draw nothing.
    const first = all.findIndex((c) => !c.isSpace);
    if (first < 0) return [];
    const parts = all.slice(first, all.findLastIndex((c) => !c.isSpace) + 1);
    const [x, y] = [Math.floor(Math.min(...parts.map((c) => c.left))), Math.floor(Math.min(...parts.map((c) => c.top)))];
    const [right, bottom] = [Math.ceil(Math.max(...parts.map((c) => c.right))), Math.ceil(Math.max(...parts.map((c) => c.bottom)))];
    return [{
      characters: parts.filter((c) => !c.isSpace).length,
      width: parts.reduce((sum, c) => sum + c.right - c.left, 0),
      height: Math.max(...parts.map((c) => c.bottom - c.top)),
      box: { x, y, width: right - x, height: bottom - y },
      isFaint: parts.every((c) => c.opacity < 0.02),
      isCut: parts.some((c) => c.isCut),
    }];
  });
  return { characters: found.reduce((sum, l) => sum + l.characters, 0) + unplaced, lines: found };
}

const isInside = (box, x, y) => x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;

/**
 * Checks the lines of a frame with a second picture of it, in which all text is transparent. Where the two differ, there is
 * text. Returns what text.json holds: { characters, ink, loose, lines }. `ink` counts those pixels, and `loose` those in no box.
 *
 * Letters can reach a little out of their rectangle. So a box grows to text that is at most a quarter of its line away. The
 * judge refuses a box that got too large. A line that is almost clear or cut off at the edge can show nothing at all. It
 * is left out if its box has one single colour, with and without the text. The check of flat areas covers that place.
 */
export function proveLines({ characters, lines }, picture, clear) {
  const { width, height, data } = picture;
  if (clear.width !== width || clear.height !== height) throw new Error("The picture without text has another size");
  const ink = [];
  for (let at = 0; at < width * height; at++) {
    const o = at * 4;
    if (data[o] !== clear.data[o] || data[o + 1] !== clear.data[o + 1] || data[o + 2] !== clear.data[o + 2] || data[o + 3] !== clear.data[o + 3]) ink.push([at % width, Math.floor(at / width)]);
  }
  const grown = lines.map((line) => ({ ...line, box: { ...line.box } }));
  let loose = 0;
  for (const [x, y] of ink) {
    if (grown.some(({ box }) => isInside(box, x, y))) continue;
    let best;
    for (const [i, { box, height: size }] of lines.entries()) {
      const away = Math.max(box.x - x, x - (box.x + box.width - 1), box.y - y, y - (box.y + box.height - 1));
      if (away <= size / 4 && (!best || away < best.away)) best = { away, box: grown[i].box };
    }
    if (!best) {
      loose++;
      continue;
    }
    const { box } = best;
    const [right, bottom] = [Math.max(box.x + box.width, x + 1), Math.max(box.y + box.height, y + 1)];
    [box.x, box.y] = [Math.min(box.x, x), Math.min(box.y, y)];
    [box.width, box.height] = [right - box.x, bottom - box.y];
  }
  const isPlain = ({ x: left, y: top, width: w, height: h }) => {
    const first = data.readUInt32LE((top * width + left) * 4);
    const isFirst = (pixels, x, y) => pixels.readUInt32LE((y * width + x) * 4) === first;
    for (let y = top; y < top + h; y++) for (let x = left; x < left + w; x++) if (!isFirst(data, x, y) || !isFirst(clear.data, x, y)) return false;
    return true;
  };
  const [kept, gone] = [[], []];
  for (const { isFaint, isCut, ...line } of grown) ((isFaint || isCut) && isPlain(line.box) ? gone : kept).push(line);
  return { characters: characters - gone.reduce((sum, l) => sum + l.characters, 0), ink: ink.length, loose, lines: kept };
}

/**
 * Makes all text transparent, and changes nothing else: `color` stays, because borders and icons may use it. All of this is
 * inherited, so it reaches list numbers and shadow roots. `::first-letter` is not named, because that would split words.
 */
export const CLEAR_TEXT = ["*", "*::before", "*::after"]
  .map((what) => `${what} { -webkit-text-fill-color: transparent !important; -webkit-text-stroke-color: transparent !important; text-shadow: none !important; text-emphasis-color: transparent !important }`)
  .concat("svg text, svg text * { fill: transparent !important; stroke: transparent !important }")
  .join("\n");
