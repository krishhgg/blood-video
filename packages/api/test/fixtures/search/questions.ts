// What document.querySelectorAll() and that of an element find, with the answers that https://www.w3.org/TR/selectors-4/ gives, written down
// before record.mjs asked Chrome. `*` in front: the search is that of the element with this number.

/** An element: its tag, its attributes, and what is in it. `n` is its number in the answers. */
export type Shape = readonly [tag: string, attributes: Readonly<Record<string, string>>, ...inside: (Shape | string)[]];
/** As a project returns it. In the page it is inside of elements that are not its own. */
export const TREE: Shape =
  ["main", { n: "0", id: "top", class: "card open" },
    ["h1", { n: "1", class: "title Big", "data-slot": "title" }, "Text"],
    ["div", { n: "2", class: "row  card", "data-state": "open", lang: "en-US" },
      ["p", { n: "3", class: "a b" }, "one ", ["b", { n: "4" }, "two"]],
      ["p", { n: "5", title: "" }],
      ["div", { n: "6", class: "a" }, ["i", { n: "7", class: "icon", "data-x": "a b-c" }], ["p", { n: "8", class: "b" }]]],
    ["svg", { n: "9", viewBox: "0 0 4 4", class: "icon" },
      ["g", { n: "10" }, ["path", { n: "11", d: "M0 0L4 4", class: "a" }], ["linearGradient", { n: "12", id: "g1" }]],
      ["path", { n: "13", d: "M4 0L0 4" }]],
    ["ul", { n: "14", role: "list" }, ["li", { n: "15", "aria-current": "true" }], ["li", { n: "16" }], ["li", { n: "17", class: "last" }]]];

export const SEARCHES: [search: string, found: number[]][] = [
  ["#top", [0]],
  [".card", [0, 2]],
  [".card.row", [2]],
  [".big", []],
  [".title.Big", [1]],
  ["p", [3, 5, 8]],
  ["P", [3, 5, 8]],
  ["p.a", [3]],
  [".row p", [3, 5, 8]],
  [".row > p", [3, 5]],
  [".card .a", [3, 6, 11]],
  [".card .card .a", [3, 6]],
  [".row div", [6]],
  ["h1 + div.card", [2]],
  ["h1 ~ svg", [9]],
  ["p + p", [5]],
  ["li ~ li", [16, 17]],
  ["li + li.last", [17]],
  ["i + p, h1, #g1", [1, 8, 12]],
  ["li,li", [15, 16, 17]],
  ["[data-state]", [2]],
  ["[data-state=open]", [2]],
  ["[data-state='Open']", []],
  ["[data-state=\"Open\" i]", [2]],
  ["[data-x~=\"b-c\"]", [7]],
  ["[data-x^=a], [data-x$=\"c\"]", [7]],
  ["[data-x*=' b']", [7]],
  ["[data-x*='']", []],
  ["div.card[lang|=en]", [2]],
  ["p[title]", [5]],
  ["p[TITLE='']", [5]],
  ["[role=list] > *", [15, 16, 17]],
  ["li[aria-current=true]", [15]],
  ["svg path", [11, 13]],
  ["svg > path", [13]],
  ["path[d='M4 0L0 4']", [13]],
  ["svg[viewBox]", [9]],
  // By the standard only HTML ignores the case of names. We expected [] here and for lineargradient, and Chrome finds them.
  ["svg[viewbox]", [9]],
  ["linearGradient", [12]],
  ["lineargradient", [12]],
  ["body #top", [0]],
  ["html h1", [1]],
  ["  .row\n>\tp  ", [3, 5]],
  ["style[data-styled][data-styled-version='6.1.0']", []],
  ["main main", []],
  ["*2 p", [3, 5, 8]],
  ["*2 div", [6]],
  ["*2 *", [3, 4, 5, 6, 7, 8]],
  ["*2 .card p", [3, 5, 8]],
  ["*2 .card > p", [3, 5]],
  ["*2 main > div > p", [3, 5]],
  ["*2 #top", []],
  ["*9 g path", [11]],
  ["*3 [n='4']", [4]],
];
/** Parts for more of them, put together at random and answered by Chrome alone: searches.json. */
export function randomSearches(count: number): string[] {
  let seed = 7;
  const pick = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const one = (list: readonly string[]) => list[pick(list.length)]!;
  const part = () => {
    const tag = one(["", "", "", "p", "li", "path", "h1", "b", "svg", "g", "ul", "main", "i"]);
    const more = Array.from({ length: pick(3) }, () => one([".a", ".b", ".card", ".icon", ".open", ".row", ".last", "#top", "#g1", "[data-x]", "[data-state=open]", "[role]", "[data-slot|=title]", "[aria-current^=t]"])).join("");
    return tag + more || one([".a", ".card", "p", "li", "path"]);
  };
  const chain = () => Array.from({ length: 1 + pick(3) }, part).reduce((all, next) => all + one([" ", " ", " ", " > ", ">", " + ", "~"]) + next);
  return Array.from({ length: count }, () => (pick(4) === 0 ? `*${one(["2", "6", "9", "14"])} ` : "") + Array.from({ length: 1 + (pick(5) === 0 ? 1 : 0) }, chain).join(", "));
}
