// What a project does with emotion and styled-components, and what a script can do with a <style> of its own. Runs here and in Chrome.
import { css, Global, jsx, keyframes, ThemeProvider } from "@emotion/react";
import styled from "@emotion/styled";
import type { ReactNode } from "react";
import sc, { createGlobalStyle, css as scCss, keyframes as scKeyframes, ThemeProvider as ScThemeProvider } from "styled-components";

const text = `
  display: flex; user-select: none; appearance: none; color: rgb(10, 20, 30);
  &:hover { opacity: 0.5 } &:focus-visible { outline: none } &::before { content: "a"; position: absolute } &:not(:last-child) { margin-right: 4px }
  &::placeholder { color: red } &::selection { color: red } &:read-only { color: red } &::-webkit-scrollbar { display: none } &::-moz-focus-inner { border: 0 }
  .inside & { color: blue } & > p, & + & { margin: 0 } svg { fill: red } &.is-on { color: green }
  @media (min-width: 5px) { width: 5px; &:hover { width: 6px } } @supports (display: grid) { display: grid } @container (min-width: 1px) { height: 1px }
`;
const page = "@font-face { font-family: Own; src: url(own.woff2) } html, body { margin: 0 } *, *::before { box-sizing: border-box } :root { --size: 4px } @layer base { p { margin: 0 } }";

const move = keyframes`from { transform: translateX(0) } 50%, 60% { opacity: 0 } to { transform: translateX(9px) }`;
const Card = styled.div(text);
const Bar = styled("div", { shouldForwardProp: (name) => name !== "w" })<{ w: number }>`width: ${({ w }) => w}px; transition: width 1s;`;
const Themed = styled.p`color: ${({ theme }) => (theme as { ink?: string }).ink};`;

const scMove = scKeyframes`from { transform: translateX(0) } 50%, 60% { opacity: 0 } to { transform: translateX(9px) }`;
const ScCard = sc.div`${text}`;
const ScBar = sc.div<{ $w: number }>`width: ${({ $w }) => $w}px; transition: width 1s;`;
const ScMoving = sc.i<{ $on: boolean }>`${({ $on }) => $on && scCss`animation: ${scMove} 1s linear;`}`;
const ScPage = createGlobalStyle<{ $size: number }>`${page} p { font-size: ${({ $size }) => $size}px }`;
const ScThemed = sc.p`color: ${({ theme }) => theme["ink"] as string};`;
const ScInside = sc(ScCard)`${ScBar} { height: 3px }`;

/** Frames 0 to 3 of each. */
export const SCENES: Record<string, (frame: number) => ReactNode> = {
  "emotion": (frame) => (
    <ThemeProvider theme={{ ink: frame < 2 ? "red" : "blue" }}>
      <Card />
      <Bar w={frame} />
      <Bar w={(frame * 2) % 3} />
      <Themed />
      {jsx("i", { css: css`animation: ${move} 1s linear;` })}
    </ThemeProvider>
  ),
  /** The styles for the page change, come and go. */
  "emotion-page": (frame) => (
    <>
      <Bar w={1} />
      <Global styles={css`${page} p { font-size: ${frame}px }`} />
      {frame % 2 === 1 && <Global styles={{ em: { color: "red" } }} />}
    </>
  ),
  "styled-components": (frame) => (
    <ScThemeProvider theme={{ ink: frame < 2 ? "red" : "blue" }}>
      <ScInside />
      <ScBar $w={frame} />
      <ScCard />
      <ScBar $w={(frame * 2) % 3} />
      <ScThemed />
      <ScMoving $on={frame > 1} />
    </ScThemeProvider>
  ),
  "styled-components-page": (frame) => (
    <>
      <ScBar $w={1} />
      <ScPage $size={frame} />
      {frame % 2 === 1 && <ScPage $size={7} />}
    </>
  ),
};

/** Each is run on a new <style>, which is empty and in the head unless it says otherwise. The answers are compared as text. */
export const USES: Record<string, (style: HTMLStyleElement, head: HTMLHeadElement) => unknown> = {
  "a new one has no sheet": () => document.createElement("style").sheet,
  "in the page it has one": (s) => [s.sheet === null, s.sheet === s.sheet, s.sheet!.ownerNode === s, s.sheet!.cssRules.length],
  "rules in order": (s) => [s.sheet!.insertRule(".a{}"), s.sheet!.insertRule(".b{}", 1), s.sheet!.insertRule(".c{}", 1), s.sheet!.insertRule(".d{}"), s.sheet!.cssRules.length],
  "the list is live": (s) => { const list = s.sheet!.cssRules; s.sheet!.insertRule(".a{}"); return [list.length, list === s.sheet!.cssRules]; },
  "taking one away": (s) => { s.sheet!.insertRule(".a{}"); return [s.sheet!.deleteRule(0), s.sheet!.cssRules.length]; },
  "an index too far": (s) => s.sheet!.insertRule(".a{}", 1),
  "an index below 0": (s) => s.sheet!.insertRule(".a{}", -1),
  "an index in letters": (s) => s.sheet!.insertRule(".a{}", "x" as unknown as number),
  "taking away what is not there": (s) => s.sheet!.deleteRule(0),
  "no rule given": (s) => (s.sheet!.insertRule as () => number)(),
  "a refused rule": (s) => s.sheet!.insertRule(".a::-moz-focus-inner{}"),
  "a refused rule and an index too far": (s) => s.sheet!.insertRule(".a::-moz-focus-inner{}", 3),
  "a refused rule leaves nothing": (s) => { try { s.sheet!.insertRule(".a::-moz-focus-inner{}"); } catch { /* as packages do */ } return s.sheet!.cssRules.length; },
  "rules are not in the text": (s) => { s.sheet!.insertRule(".a{}"); return [s.textContent, s.firstChild === null]; },
  "a new text makes a new sheet": (s) => { const before = s.sheet!; before.insertRule(".a{}"); s.appendChild(document.createTextNode("")); return [s.sheet === before, s.sheet!.cssRules.length]; },
  "taken out and in again": (s, head) => { s.sheet!.insertRule(".a{}"); s.remove(); const out = s.sheet; head.appendChild(s); return [out, s.sheet!.cssRules.length]; },
  "moved to where it is": (s, head) => { s.sheet!.insertRule(".a{}"); head.insertBefore(s, null); return s.sheet!.cssRules.length; },
  "an attribute keeps the rules": (s) => { s.sheet!.insertRule(".a{}"); s.setAttribute("data-a", "1"); return s.sheet!.cssRules.length; },
  "the text": (s) => { const text = document.createTextNode("a"); s.appendChild(text); text.data = "b"; return [s.textContent, text.nodeValue, text.nodeType, text.nodeName, s.firstChild === text, text.parentNode === s]; },
  "textContent": (s) => { s.textContent = "a"; const first = (s.firstChild as Text).data; s.textContent = ""; return [first, s.firstChild]; },
  "around it": (s, head) => [s.parentNode === head, s.parentElement === head, s.nextSibling, s.nextElementSibling, document.head === head],
  "beside it": (s, head) => { const other = document.createElement("style"); head.insertBefore(other, s); const next = [other.nextSibling === s, other.nextElementSibling === s, s.nextSibling]; other.remove(); return [...next, other.parentNode, other.nextSibling]; },
  "before itself": (s, head) => [head.insertBefore(s, s) === s, s.parentNode === head],
  "before one that is not there": (s, head) => head.insertBefore(s, document.createElement("style")),
  "taking out what is not there": (_, head) => head.removeChild(document.createElement("style")),
  "removeChild gives it back": (s, head) => [head.removeChild(s) === s, s.parentNode],
  "nothing given": (_, head) => (head.appendChild as (value: unknown) => unknown)(null),
  "one value for insertBefore": (s, head) => (head.insertBefore as (value: unknown) => unknown)(s),
  "found by its attribute": (s, head) => { s.setAttribute("data-mine", "a b"); const all = (text: string, where: ParentNode = document) => where.querySelectorAll(text).length; return [all("style[data-mine]"), all('style[data-mine^="a "]'), all('style[data-mine="b"]'), all("style[data-mine]:not([data-s])"), all("style[data-mine]:not([data-mine])"), all("style[data-mine]", head), all("head > style[data-mine]"), all("html style[data-mine]"), head.querySelector("style[data-mine]") === s, document.querySelector("[data-mine]") === s]; },
  "not found": (_, head) => [document.querySelector('style[data-emotion="css-global 1"]'), head.querySelector('meta[property="csp-nonce"]'), head.querySelector('meta[name="sc-nonce"]')],
};
/** What came back, or the name of what was thrown. */
export function use(name: string): string {
  const style = document.createElement("style");
  document.head.insertBefore(style, null);
  try {
    return JSON.stringify(USES[name]!(style, document.head)) ?? "undefined";
  } catch (error) {
    return `thrown: ${(error as Error).name}`;
  } finally {
    style.remove();
  }
}
