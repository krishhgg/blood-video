// Compares which elements a selector matches here and in Chromium.
//
//   cd <a folder with playwright> && node <this file> cases <file> [count] [seed] [has]    writes random trees with random selectors, one JSON text on a line,
//                                                               and with `has` many of them with a `:has()`
//   ... node <this file> compare <cases> <answers>        lists every difference
//   ... node <this file> record <cases> <answers>         the same, and writes selectors.jsonl if there is none
//
// A case is {"nodes":[...],"rules":[{"text", "around": place of the rule around it or null}, ...]}. An answer has null for each rule that is dropped, or
// [is it sure that Chromium keeps it, [[ids, classes, tags, pseudo-element or "", one of "ny?" for each element], ...]].
//
// Every rule sets a custom property, and the computed style says which elements have it. For the specificity, a second rule that matches
// everything has exactly the one that we give. With equal ones, the later rule wins in both orders.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const lines = (file) => readFileSync(file, "utf8").trimEnd().split("\n").map((line) => JSON.parse(line));

function* cases(count, seed, isAboutHas) {
  const pick = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const one = (list) => list[pick(list.length)];
  const some = (max, make) => Array.from({ length: pick(max + 1) }, make);
  const HTML = ["div", "div", "div", "p", "span", "b", "a", "input", "x-y", "video"];
  const SVG = ["g", "linearGradient", "a", "path", "foreignObject"];
  const CLASSES = ["a", "a", "b", "b", "c", "A", "é", "a:b", "1", "a-b"];
  const VALUES = ["a", "a", "b", "A", "a b", "a-b", "", " ", "ab", "b\ta", "a\u00a0b", "\"", "ä"];
  const NAMES = ["title", "title", "data-x", "type", "lang", "href", "viewBox", "checked"];
  const escape = (name) => {
    const kind = pick(8);
    if (kind === 0) return [...name].map((c) => `\\${c.codePointAt(0).toString(16)} `).join("");
    if (kind === 1) return `\\${name.codePointAt(0).toString(16).padStart(6, "0")}${name.slice(1).replace(/[^\w-]/g, "\\$&")}`;
    return name.replace(/^\d/, (c) => `\\3${c} `).replace(/[^\w\u0080-\uffff\\ -]/g, "\\$&");
  };
  const cased = (text) => (pick(6) === 0 ? text.toUpperCase() : text);
  const space = () => one(["", "", "", "", " ", "/**/", " /* a */ ", "\n"]);
  const steps = () => {
    const n = one(["", "", "+", "-"]) + one(["", "", "0", "1", "2", "2", "3", "10", "99999999999"]) + cased("n");
    const b = one(["0", "1", "1", "2", "3", "99999999999"]);
    return one(["even", "odd", "ODD", b, `+${b}`, `-${b}`, n, n, `${n}+${b}`, `${n}-${b}`, `${n} + ${b}`, `${n} -${b}`, `${n}- ${b}`, `${n}${b}`, `${n} ${b}`, `${n}+ +${b}`, `+ ${n}`, `${n}/**/+${b}`, `${n}+/**/${b}`, `1.0n`, ".5n", "+.5", "1e0", "1e1n", "5%", "1px", "n-", "-n-1", "--n", "2 n", `${n}-0${b}`, "\\6e", `${n} +${b} x`, "", "+", "2n + -1"]);
  };
  const attribute = () => {
    const name = one(["", "", "", "", "", "", "*|", "|", "z|"]) + cased(one(NAMES));
    if (pick(4) === 0) return `[${space()}${name}${space()}]`;
    const value = one(VALUES);
    const written = /^[a-z][\w-]*$/i.test(value) && pick(2) ? escape(value) : pick(2) ? `"${value.replace(/["\\]/g, "\\$&")}"` : `'${value}'`;
    return `[${space()}${name}${space()}${one(["=", "=", "~=", "|=", "^=", "$=", "*="])}${space()}${written}${one(["", "", "", " i", " s", " I", "i", " x", " i i"])}${space()}]`;
  };
  const pseudo = (depth, isNested) => {
    const kind = pick(20);
    if (kind < 6) return `:${cased(one(["root", "empty", "first-child", "last-child", "only-child", "first-child", "last-child", "empty", "scope"]))}`;
    if (kind < 9) return `:${cased(one(["nth-child", "nth-child", "nth-last-child", "nth-of-type"]))}(${space()}${steps()}${pick(12) === 0 ? " of .a" : ""}${space()})`;
    if (kind < 15 && depth < 3) return `:${cased(one(["is", "is", "where", "not", "not"]))}(${list(depth + 1, isNested)})`;
    if (kind === 15 && depth < 3) return `:has(${one(["", "", "> ", "+ ", "~"])}${list(depth + 1, isNested)})`;
    if (kind === 16) return one(["::before", ":after", "::BEFORE", "::marker", "::-webkit-zed", "::-moz-selection", "::zed", "::part(a)", "::part", "::before:hover", "::first-line", ":selection", "::cue"]);
    return `:${one(["hover", "focus", "active", "disabled", "checked", "link", "visited", "paused", "defined", "lang(en)", "zed", "blank", "is", "not()", "is()", "hover()", "first-of-type", "enabled", "target", "any-link", "host", "host(.a)", "host-context(#i)", "host(.a b)", "host()", "host(.a, b)", "not(:host(#i))", "host-context", "read-only", "where(::before, .a)", "is(.a, ::zed)"])}`;
  };
  const compound = (depth, isNested) => {
    const type = pick(3) ? "" : one([one(HTML), cased(one(HTML)), one(SVG), "*", "*", "*|a", "|a", "*|*", "z|b", "lineargradient"]);
    const parts = Array.from({ length: (type ? 0 : 1) + (pick(3) ? 0 : 1 + pick(2)) }, () => {
      const kind = pick(isNested ? 15 : 12);
      if (kind < 6) return `.${escape(one(CLASSES))}`;
      if (kind < 7) return `#${escape(one(["i", "j", "I", "1"]))}`;
      if (kind < 9) return attribute();
      if (kind < 12) return pseudo(depth, isNested);
      return "&";
    });
    if (isAboutHas && depth < 3 && pick(3) === 0) parts.push(`:has(${Array.from({ length: one([1, 1, 2, 3]) }, () => one(["", "> ", ">", "> ", pick(4) ? "" : "+ "]) + compound(3, isNested)).join(one([",", ", "]))})`);
    return type + parts.join(pick(15) ? "" : "/**/");
  };
  const complex = (depth, isNested) => {
    let out = compound(depth, isNested);
    for (let n = one([0, 0, 0, 1, 1, 2, 4]); n > 0; n--) out += one([" ", " ", " ", ">", " > ", "+", " ~ ", " + ", "/**/ ", "~"]) + compound(depth, isNested);
    return out;
  };
  const list = (depth, isNested) => Array.from({ length: one([1, 1, 1, 2, 3]) }, () => space() + complex(depth, isNested) + space()).join(",");
  const PIECES = [",", " ", ">", "+", "~", ":", "::", ".", "#", "*", "|", "&", "(", ")", "[", "]", "=", "\\", '"', "1", "-", "n", "/**/", "!", "||", "%", "a", "@", ";"];
  const broken = (text) => {
    const at = pick(text.length + 1);
    return (text.slice(0, at) + (pick(3) ? one(PIECES) : "") + text.slice(at + pick(2))).toWellFormed();
  };
  for (let i = 0; i < count; i++) {
    const nodes = [{ parent: null, tag: "html", svg: false, attributes: some(1, () => ({ name: "class", value: "a" })) }];
    for (let n = 3 + pick(12); n > 0; n--) {
      // What is inside of a control or a video has no computed style.
      const parents = nodes.flatMap((node, at) => (node.tag !== undefined && node.tag !== "input" && node.tag !== "video" ? [at] : []));
      const parent = pick(3) ? parents.at(-1) : one(parents);
      if (pick(4) === 0) {
        nodes.push({ parent, [one(["text", "text", "comment"])]: one(["", " ", "a", "\n"]) });
        continue;
      }
      const svg = nodes[parent].tag !== "foreignObject" && (nodes[parent].svg || pick(8) === 0);
      const attributes = new Map();
      if (pick(3)) attributes.set("class", Array.from({ length: 1 + pick(3) }, () => one(CLASSES)).join(one([" ", " ", "\n", "  ", "\u00a0"])));
      if (pick(4) === 0) attributes.set("id", one(["i", "j", "I", "1"]));
      for (const name of some(2, () => one(NAMES))) attributes.set(svg ? name : name.toLowerCase(), one(VALUES));
      nodes.push({ parent, tag: svg ? (nodes[parent].svg ? one(SVG) : "svg") : one(HTML), svg, attributes: [...attributes].map(([name, value]) => ({ name, value })) });
    }
    const rules = [];
    for (let n = 0; n < 24; n++) {
      const around = n > 0 && pick(4) === 0 ? pick(n) : null;
      let text = (around !== null && pick(3) === 0 ? one(["> ", "+", "~ "]) : "") + list(0, around !== null || pick(10) === 0);
      if (pick(6) === 0) text = broken(text);
      // What is left open takes the rule with it. That is a question for compare.mjs.
      const plain = text.replace(/\\./gs, "a").replace(/\/\*.*?\*\//gs, "").replace(/"[^"\n]*"|'[^'\n]*'/g, "");
      const open = plain.replace(/[^()[\]]/g, "");
      if (/[{};"'\\]|\/\*/.test(plain) || [...open].reduce((stack, c) => (stack === null ? null : "([".includes(c) ? stack + c : { ")": "(", "]": "[" }[c] === stack.at(-1) ? stack.slice(0, -1) : null), "") !== "") text = ".a";
      rules.push({ text, around });
    }
    yield { nodes, rules };
  }
}

/** Runs in the browser. */
function compare(pairs) {
  CSS.registerProperty({ name: "--w", syntax: "*", inherits: false });
  const sheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [sheet];
  const faults = [];
  const counts = { rules: 0, dropped: 0, unsure: 0, no: 0, yes: 0, notKnown: 0, weights: 0 };
  for (const [{ nodes, rules }, answers] of pairs) {
    const made = nodes.map((n) => (n.text !== undefined ? document.createTextNode(n.text) : n.comment !== undefined ? document.createComment(n.comment) : document.createElementNS(n.svg ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml", n.tag)));
    nodes.forEach((n, i) => {
      for (const { name, value } of n.attributes ?? []) made[i].setAttribute(name, value);
      if (n.parent !== null) made[n.parent].append(made[i]);
    });
    document.documentElement?.remove();
    document.append(made[0]);
    const elements = made.filter((one) => one instanceof Element);
    const wrap = (i, body) => {
      let text = `${rules[i].text}\n{${body}}`;
      for (let at = rules[i].around; at !== null; at = rules[at].around) text = `${rules[at].text}\n{${text}}`;
      return text;
    };
    rules.forEach(({ around }, i) => {
      const fault = (what) => faults.push({ what, css: wrap(i, ""), html: made[0].outerHTML, answer: JSON.stringify(answers[i]) });
      sheet.replaceSync(wrap(i, "--w:1"));
      let rule = sheet.cssRules[0];
      for (let at = around; at !== null; at = rules[at].around) rule = rule?.cssRules[0];
      const isThere = rule instanceof CSSStyleRule;
      counts.rules++;
      if (answers[i] === null) {
        counts.dropped++;
        if (isThere) fault("Chromium keeps it");
        return;
      }
      const [isSure, selectors] = answers[i];
      if (!isSure) counts.unsure++;
      else if (!isThere) return fault("Chromium drops it");
      const own = selectors.filter(([, , , pseudo]) => pseudo === "");
      let weighed = null;
      elements.forEach((element, at) => {
        const found = own.map((one) => one[4][at]);
        const has = getComputedStyle(element).getPropertyValue("--w") === "1";
        const mine = found.includes("y") ? "yes" : found.includes("?") ? "notKnown" : "no";
        counts[mine]++;
        if (mine !== "notKnown" && has !== (mine === "yes")) return fault(`element ${at}: ${has}`);
        if (mine === "yes" && !found.includes("?")) weighed ??= at;
      });
      if (weighed === null) return;
      counts.weights++;
      const best = own.filter((one) => one[4][weighed] === "y").sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2])[0];
      const [ids, classes, tags] = best;
      const probe = ids + classes + tags === 0 ? "*" : `:not(${"#z".repeat(ids)}${".z".repeat(classes)}${ids + classes > 0 ? "" : ":where(z)"}${" z".repeat(tags)})`;
      const wins = [[probe, null], [null, probe]].map(([first, last]) => {
        sheet.replaceSync(`${first ? `${first}{--w:2}` : ""}${wrap(i, "--w:1")}${last ? `${last}{--w:2}` : ""}`);
        return getComputedStyle(elements[weighed]).getPropertyValue("--w");
      });
      if (wins.join() !== "1,2") fault(`specificity ${best.slice(0, 3)}: ${wins}`);
    });
  }
  return { faults, counts };
}

const [command, texts, answers] = process.argv.slice(2);
if (command === "cases") {
  writeFileSync(texts, `${[...cases(Number(process.argv[4] ?? 200), Number(process.argv[5] ?? 1), process.argv[6] === "has")].map((one) => JSON.stringify(one)).join("\n")}\n`);
} else {
  const all = lines(texts);
  const found = lines(answers);
  if (all.length !== found.length) throw new Error(`${all.length} cases and ${found.length} answers`);
  const { chromium } = createRequire(process.cwd() + "/")("playwright");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent("<!doctype html><p>");
  const { faults, counts } = await page.evaluate(compare, all.map((one, i) => [one, found[i]]));
  console.log(`Chromium ${browser.version()}: ${all.length} trees, ${faults.length} differences`, counts);
  for (const fault of faults.sort((a, b) => a.css.length - b.css.length).slice(0, 25)) console.log(JSON.stringify(fault));
  await browser.close();
  if (faults.length > 0) process.exitCode = 1;
  else if (command === "record") writeFileSync(join(import.meta.dirname, "selectors.jsonl"), `${all.map((one, i) => `${JSON.stringify(one)}\n${JSON.stringify(found[i])}`).join("\n")}\n`);
}
