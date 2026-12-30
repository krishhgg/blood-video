// Compares what `read` makes of a style sheet with what Chromium makes of it.
//
//   cd <a folder with playwright> && node <this file> cases <file>     writes the texts of all cases, one JSON string on a line
//   ... node <this file> compare <texts> <answers>                     the answers of `read` as JSON, one on a line. Lists every difference.
//   ... node <this file> record <texts> <answers>                      the same, and writes sheets.jsonl if there is none
//
// Our answer is written out as a clean style sheet, with every bracket closed and nothing that was dropped. Chromium reads that one and
// the original, and both have to give the same rules. That finds what we lose or cut in the wrong place. To find what we keep although
// Chromium drops it, every rule of ours also has to be there in Chromium, unless its selector, its condition or its descriptors are the
// reason, because `read` does not look at those.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { edges, sheets } from "./cases.mjs";

const lines = (file) => readFileSync(file, "utf8").trimEnd().split("\n").map((line) => JSON.parse(line));
/** An item of a rule is written as `{"Rule":{"0":…}}`. */
const plain = (value) => (value !== null && typeof value === "object" ? (!Array.isArray(value) && Object.keys(value).join() === "0" ? plain(value[0]) : Array.isArray(value) ? value.map(plain) : Object.fromEntries(Object.entries(value).map(([key, one]) => [key, plain(one)]))) : value);

/** The same sheets with one or two faults, by chance but the same in each run. */
function* broken(texts, count, seed) {
  const pick = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const PIECES = ["{", "}", "(", ")", "[", "]", ";", ":", "!", "\\", '"', "'", "/*", "*/", "\n", "@", ",", "url(", "<!--", "-->", "--", " ", "{}", "a", "\\61 ", "\0", "#", ".", "@media", "!important", "&", "\u00e9"];
  for (let i = 0; i < count; i++) {
    let css = texts[pick(texts.length)];
    // A part of about 200 characters, so that a fault cannot hide what comes after it, and the file stays small.
    if (css.length > 240) {
      const from = pick(css.length - 200);
      css = css.slice(from, from + 100 + pick(200));
    }
    for (let faults = 1 + pick(2); faults > 0; faults--) {
      const at = pick(css.length + 1);
      const kind = pick(5);
      if (kind === 0) css = css.slice(0, at);
      else if (kind === 1) css = css.slice(0, at) + css.slice(at + 1);
      else if (kind === 2) css = css.slice(0, at) + PIECES[pick(PIECES.length)] + css.slice(at + 1);
      else if (kind === 3) css = css.slice(0, at) + PIECES[pick(PIECES.length)] + css.slice(at);
      else {
        const other = pick(css.length + 1);
        css = css.slice(0, Math.min(at, other)) + css.slice(Math.max(at, other));
      }
    }
    yield css.toWellFormed();
  }
}

/** Runs in the browser. */
function compare(pairs) {
  const style = document.head.appendChild(document.createElement("style"));
  const parse = (css) => ((style.textContent = css), style.sheet);
  const string = (text) => `"${[...text].map((c) => (/[a-z0-9 ]/i.test(c) ? c : `\\${c.codePointAt(0).toString(16)} `)).join("")}"`;
  const layer = (parts) => parts.map((part) => CSS.escape(part)).join(".");
  const print = (item) => {
    if ("Declaration" in item) {
      const { name, value, important } = item.Declaration;
      return `${CSS.escape(name)}:${value}${value.endsWith("\\") ? "\n" : ""}${important ? "!important" : ""};`;
    }
    const { kind, prelude, body } = item.Rule;
    const block = `{${body.map(print).join("\n")}}\n`;
    const [name, data] = typeof kind === "string" ? [kind] : Object.entries(kind)[0];
    if (name === "Style") return `${prelude}${prelude.endsWith("\\") ? "\n" : ""}${block}`;
    if (name === "Media") return `@media ${prelude}${block}`;
    if (name === "Supports") return `@supports ${prelude}${block}`;
    if (name === "FontFace") return `@font-face${block}`;
    if (name === "Property") return `@property ${prelude}${block}`;
    if (name === "Import") return `@import ${prelude};\n`;
    if (name === "Layer") return `@layer ${layer(data.name)}${block}`;
    if (name === "LayerOrder") return `@layer ${data.names.map(layer).join(",")};\n`;
    if (name === "Keyframes") return `@${data.is_prefixed ? "-webkit-" : ""}keyframes ${string(data.name)}${block}`;
    return `${data.text}\n`;
  };
  const TYPES = { CSSStyleRule: "Style", CSSMediaRule: "Media", CSSSupportsRule: "Supports", CSSFontFaceRule: "FontFace", CSSPropertyRule: "Property", CSSImportRule: "Import", CSSLayerBlockRule: "Layer", CSSLayerStatementRule: "LayerOrder", CSSKeyframesRule: "Keyframes" };
  const typeOf = (rule) => TYPES[rule.constructor.name];
  const show = (rule) => {
    const type = typeOf(rule);
    if (type === "Keyframes") return ["Keyframes", rule.name, [...rule.cssRules].map((one) => [one.keyText, one.style.cssText])];
    if (type === "Style") return ["Style", rule.selectorText, rule.style.cssText, [...rule.cssRules].map(show)];
    if (type === "Media" || type === "Supports" || type === "Layer") return [type, rule.conditionText ?? rule.name, [...rule.cssRules].map(show)];
    return rule.cssText;
  };
  const shown = (sheet) => JSON.stringify([...sheet.cssRules].map(show)).replaceAll("\\u0000", "\ufffd").replaceAll("\\r\\n", "\\n").replaceAll("\\r", "\\n").replaceAll("\\f", "\\n");
  // Chromium keeps the value of a custom property at the end of a cut off sheet without what closes it. We close it.
  const isCut = (css) => !shown(parse(`${css}\nzz{}`)).endsWith('["Style","zz","",[]]]');
  const isSameUpToEnd = (a, b) => {
    const brackets = (text) => text.replace(/(?:\\[nt]|[\s)\]}'*/\ufffd]|\\["\\])*;("[,[\]]*)$/, ";$1");
    const comment = (text) => text.replace(/\/\*(?:(?!\*\/).)*\*\/([)\]}]*;"[,[\]]*)$/, "$1");
    return brackets(a) === brackets(b) || brackets(comment(a)) === brackets(b);
  };
  let cut = 0;
  const works = (parent, css) => {
    try {
      parent.deleteRule(parent.insertRule(css, parent.cssRules.length));
      return true;
    } catch {
      return false;
    }
  };
  const unchecked = {};
  /** Every rule that we have and Chromium does not. */
  const extra = (items, parent, isNested) => {
    const theirs = [...parent.cssRules].filter((rule) => rule.constructor.name !== "CSSNestedDeclarations");
    const wrong = [];
    let at = 0;
    for (const item of items) {
      if (!("Rule" in item)) continue;
      const { kind, prelude, body } = item.Rule;
      const name = typeof kind === "string" ? kind : Object.keys(kind)[0];
      if (name === "Unread" || name === "Unknown") {
        // One of these can be there or not. Both are reported.
        if (theirs[at] && !typeOf(theirs[at])) at++;
        continue;
      }
      if (name === "Style" && !works(parent, `${prelude}{}`)) continue;
      if (theirs[at] && typeOf(theirs[at]) === name) {
        // The places of keyframes are read later, see keyframes.tsv.
        if (body.length > 0 && name !== "Keyframes" && name !== "FontFace" && name !== "Property") wrong.push(...extra(body, theirs[at], isNested || name === "Style"));
        at++;
      } else if (name === "Supports" || name === "Property" || name === "Import") unchecked[name] = (unchecked[name] ?? 0) + 1;
      else wrong.push(`${name} ${prelude}`);
    }
    // Custom properties take every value, so they show whether a declaration is there.
    const custom = (list) => list.filter((item) => "Declaration" in item && item.Declaration.name.startsWith("--")).map((item) => item.Declaration);
    if (parent.selectorText !== undefined) {
      const has = new Set([parent, ...parent.cssRules].filter((rule) => rule.style && (rule === parent || rule.constructor.name === "CSSNestedDeclarations")).flatMap((rule) => [...rule.style]));
      for (const { name, value } of custom(items)) {
        if (has.has(name)) continue;
        // Chromium drops a value with a wrong `var()` or a function like it, and `read` does not look at values.
        if (/(?:var|env|attr|if|inherit|--[^\s:;(]*)\(/i.test(value)) unchecked.Value = (unchecked.Value ?? 0) + 1;
        else wrong.push(name);
      }
    }
    return wrong;
  };
  const faults = [];
  let reported = 0;
  let empty = 0;
  for (const [css, read] of pairs) {
    if ("Err" in read) {
      reported++;
      continue;
    }
    const theirs = shown(parse(css));
    if (theirs === "[]") empty++;
    const items = read.Ok.rules.map((Rule) => ({ Rule }));
    const ours = parse(items.map(print).join(""));
    const mine = shown(ours);
    if (mine !== theirs && isSameUpToEnd(mine, theirs) && isCut(css)) cut++;
    else if (mine !== theirs) faults.push({ css, theirs, ours: mine });
    const more = extra(items, ours, false);
    if (more.length > 0) faults.push({ css, more });
    for (const { name } of read.Ok.dropped) if (!name.startsWith("@") && CSS.supports(name, "inherit")) faults.push({ css, dropped: name });
  }
  return { faults, reported, empty, cut, unchecked };
}

const [command, texts, answers] = process.argv.slice(2);
if (command === "cases") {
  const seed = Number(process.argv[5] ?? 1);
  const more = (process.argv[6] ?? "").split(",").filter(Boolean).map((file) => readFileSync(file, "utf8"));
  const whole = more.length > 0 ? more : [...sheets, ...edges];
  const all = [...new Set([...whole, ...broken([...sheets, ...sheets, ...edges, ...more, ...more], Number(process.argv[4] ?? 500), seed)])];
  writeFileSync(texts, `${all.map((css) => JSON.stringify(css)).join("\n")}\n`);
  console.log(all.length, "cases");
} else {
  const css = lines(texts);
  const read = lines(answers);
  if (css.length !== read.length) throw new Error(`${css.length} texts and ${read.length} answers`);
  const { chromium } = createRequire(process.cwd() + "/")("playwright");
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.route("**", (route) => route.abort());
  await page.setContent("<!doctype html><p>");
  const { faults, reported, empty, cut, unchecked } = await page.evaluate(compare, css.map((text, i) => [text, plain(read[i])]));
  console.log(`Chromium ${browser.version()}: ${css.length} sheets, ${faults.length} differences, ${reported} refused, ${empty} without a rule, ${cut} with a cut off value, not decided:`, unchecked);
  for (const fault of faults.slice(0, 12)) console.log(JSON.stringify(fault, null, 1).slice(0, 900));
  await browser.close();
  if (faults.length > 0) process.exitCode = 1;
  else if (command === "record") writeFileSync(join(import.meta.dirname, "sheets.jsonl"), `${css.map((text, i) => `${JSON.stringify(text)}\n${JSON.stringify(read[i])}`).join("\n")}\n`);
}
