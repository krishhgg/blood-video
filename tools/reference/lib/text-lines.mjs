// Finds the lines of text on a page, from the browser's own rectangles.

/** True for text that draws something. Spaces, joiners and accents alone do not count as characters. */
const DRAWS = /[^\p{White_Space}\p{Default_Ignorable_Code_Point}\p{Mark}]/u;

/**
 * Runs in the page. Returns the rectangle of every character of every text on it, in drawing size:
 * { characters: [[block, isSpace, x, y, width, height]], unplaced }. `block` is the number of the box whose lines the
 * text belongs to. `unplaced` counts text that is on the page and has no rectangle that a script can read.
 */
export function readCharacters(document) {
  const view = document.defaultView;
  const blocks = new Map();
  const split = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  // Below 1/510 no colour changes by half a step of 255.
  const isVisible = (element) => {
    if (view.getComputedStyle(element).visibility !== "visible") return false;
    let opacity = 1;
    for (let e = element; e; e = e.parentElement) opacity *= Number(view.getComputedStyle(e).opacity);
    return opacity >= 1 / 510;
  };
  // An element with `display: contents` has no box, but what is in it is drawn.
  const hasSize = (element) => {
    let box = element;
    while (box.parentElement && view.getComputedStyle(box).display === "contents") box = box.parentElement;
    const { width, height } = box.getBoundingClientRect();
    return width > 0 && height > 0;
  };
  const isShown = (element) => isVisible(element) && hasSize(element);
  const blockOf = (element) => {
    let block = element;
    while (block.parentElement && /^(inline|contents)$/.test(view.getComputedStyle(block).display)) block = block.parentElement;
    if (!blocks.has(block)) blocks.set(block, blocks.size);
    return blocks.get(block);
  };
  const characters = [];
  let unplaced = 0;

  const texts = document.createTreeWalker(document.body, view.NodeFilter.SHOW_TEXT);
  for (let node = texts.nextNode(); node; node = texts.nextNode()) {
    const parent = node.parentElement;
    if (!DRAWS.test(node.data) || !isVisible(parent)) continue;
    const block = blockOf(parent);
    const range = document.createRange();
    for (const { segment, index } of split.segment(node.data)) {
      range.setStart(node, index);
      range.setEnd(node, index + segment.length);
      const { x, y, width, height } = range.getBoundingClientRect();
      const draws = DRAWS.test(segment);
      if (width > 0 && height > 0) characters.push([block, draws ? 0 : 1, x, y, width, height]);
      else if (draws && hasSize(parent)) unplaced++;
    }
  }

  // Text that is not in a text node.
  for (const element of document.body.querySelectorAll("*")) {
    if (!isShown(element)) continue;
    for (const part of ["::before", "::after"]) {
      const { content } = view.getComputedStyle(element, part);
      if (/^(none|normal)$/.test(content)) continue;
      if (/\b(counter|counters|attr)\(/.test(content) || (content.match(/"(?:[^"\\]|\\.)*"/g) ?? []).some((s) => DRAWS.test(s.slice(1, -1)))) unplaced++;
    }
    const { display, listStyleType } = view.getComputedStyle(element);
    if (display === "list-item" && !/^(none|disc|circle|square)$/.test(listStyleType)) unplaced++;
    if (/^(INPUT|TEXTAREA|SELECT|IFRAME|OBJECT|EMBED)$/.test(element.tagName) || element.shadowRoot) unplaced++;
  }
  return { characters, unplaced };
}

/**
 * Puts the characters of one frame together to lines, cut at the edges of the picture:
 * { characters, lines: [{ characters, width, height, box }] }. `width` is the sum of the widths of the characters and
 * `height` that of the tallest, so that a box that is too large shows. A line of which less than a quarter of
 * each character is in the picture is left out. `characters` counts the unplaced ones too, so they are missing in the lines.
 */
export function textLines({ characters, unplaced }, width, height) {
  const lines = [];
  let line;
  let last;
  for (const [block, isSpace, x, y, w, h] of characters) {
    const overlap = last ? Math.min(last.y + last.h, y + h) - Math.max(last.y, y) : 0;
    const goesOn = last && last.block === block && overlap >= Math.min(last.h, h) / 2 && x >= last.x + last.w - h / 2 && x <= last.x + last.w + h;
    if (!goesOn) lines.push((line = []));
    last = { block, x, y, w, h };
    const [left, top, right, bottom] = [Math.max(0, x), Math.max(0, y), Math.min(width, x + w), Math.min(height, y + h)];
    if (right > left && bottom > top) line.push({ isSpace, left, top, right, bottom, share: ((right - left) * (bottom - top)) / (w * h) });
  }
  const found = lines.flatMap((all) => {
    // Spaces at the ends of a line draw nothing.
    const first = all.findIndex((c) => !c.isSpace);
    const parts = first < 0 ? [] : all.slice(first, all.findLastIndex((c) => !c.isSpace) + 1);
    const drawn = parts.filter((c) => !c.isSpace);
    if (!drawn.some((c) => c.share >= 0.25)) return [];
    const [x, y] = [Math.floor(Math.min(...parts.map((c) => c.left))), Math.floor(Math.min(...parts.map((c) => c.top)))];
    const [right, bottom] = [Math.ceil(Math.max(...parts.map((c) => c.right))), Math.ceil(Math.max(...parts.map((c) => c.bottom)))];
    return [{
      characters: drawn.length,
      width: parts.reduce((sum, c) => sum + c.right - c.left, 0),
      height: Math.max(...parts.map((c) => c.bottom - c.top)),
      box: { x, y, width: right - x, height: bottom - y },
    }];
  });
  return { characters: found.reduce((sum, l) => sum + l.characters, 0) + unplaced, lines: found };
}
