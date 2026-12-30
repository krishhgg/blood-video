// Style sheets for compare.mjs. All are our own.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const AT_RULES = /AT_RULES[^=]*= \[([^\]]*)\]/.exec(readFileSync(join(import.meta.dirname, "../src/names.blood"), "utf8"))[1].match(/[a-z-]+/g);

/** Whole sheets of different kinds. compare.mjs also breaks them. */
export const sheets = [
  // Hand-written, as in a small project.
  `:root { --accent: #f80; --gap: 24px } * , *::before, *::after { box-sizing: border-box }
.title { font-size: 80px; font-weight: 700; color: var(--accent); text-shadow: 0 2px 8px rgba(0,0,0,.4) }
.card { display: flex; gap: var(--gap); padding: 40px 60px; background: linear-gradient(135deg, #123, #456); width: calc(100% - 80px) }
.card > .icon { width: 64px } .card .label.big { font-size: 2em } .row:nth-child(2n+1) { background-color: #eee }
.badge::after { content: "new;}"; position: absolute; top: -8px } .button:hover { background: red !important }`,
  // As a tool for utility classes writes it.
  `@layer properties;@layer theme, base, components, utilities;
@layer theme { :root, :host { --spacing: 0.25rem; --color-white: #fff; --text-xl: 1.25rem; --text-xl--line-height: calc(1.75 / 1.25) } }
@layer utilities { .w-1\\/2 { width: calc(1 / 2 * 100%) } .text-\\[\\#ff8800\\] { color: #ff8800 }
.bg-white\\/10 { background-color: color-mix(in srgb, #fff 10%, transparent); @supports (color: color-mix(in lab, red, red)) { background-color: color-mix(in oklab, var(--color-white) 10%, transparent) } }
.hover\\:x { &:hover { @media (hover: hover) { color: red } } } .before\\:y::before { --tw-content: '→'; content: var(--tw-content) } }
@property --tw-x { syntax: "*"; inherits: false; initial-value: 0 }
@layer properties { @supports ((-webkit-hyphens: none) and (not (margin-trim: block))) or ((-moz-orient: inline) and (not (color:rgb(from red r g b)))) { *, ::before { --tw-x: 0; --tw-y: initial } } }`,
  // Nesting.
  `.a { color: red; & .b { color: lime } > .c { top: 0 } + .d, ~ .e { left: 0 } &.f { right: 0 } .g & { bottom: 0 }
@media (min-width: 100px) { color: blue; .h { top: 1px } width: 1px } @layer x.y { height: 2px; & { top: 3px } } color: green; a:hover { top: 4px } width: 5px }
.i { --x: { a: b; c }; --y: hover{top:1px}; top: 0; .j { .k { left: 1px } left: 2px } }`,
  // Fonts, keyframes and what comes first in a file.
  `@charset "utf-8"; @import url("data:text/css,a%7B%7D"); @import "data:text/css," layer(z) screen; @layer z; @namespace svg url(http://www.w3.org/2000/svg);
@font-face { font-family: "My Font"; src: url( data:font/woff2;base64,AA// ) format("woff2"), local("a;b"); unicode-range: U+0-7F, U+26??; font-display: swap }
@keyframes fade { from { opacity: 0 } 50.5% { opacity: .5 } to { opacity: 1 } } @-webkit-keyframes "two words" { 0% { top: 0 } } .fade { animation: fade 1s ease-in infinite }`,
  // Old rules for other browsers.
  `.clear { *zoom: 1; _height: 1px; filter: progid:DXImageTransform.Microsoft.gradient(startColorstr='#80000000', endColorstr='#80000000'); -moz-box-sizing: border-box; -webkit-box-shadow: 0 0 1px red; width: 1px\\9 }
@-moz-document url-prefix() { .clear { top: 0 } } input::-moz-placeholder { color: red } @media screen and (-webkit-min-device-pixel-ratio:0) { .clear { left: 0 } } <!-- .old { top: 0 } -->`,
  // Without spaces, as a tool makes it small.
  `a{color:red;margin:0 0 0 -1px}.b,.c>d~e+f{top:0;left:1e3px}@media print{.b{top:0}.c{--x:}}@supports not (display:grid){a{top:0}}.d{background:url(a.png)no-repeat;content:"\\201C"}.e:not(.f,:is(g,h)){top:0!important}@layer q{}.i{color:#FFF;z-index:+1}`,
  // Rules that this package does not read.
  `@container card (width > 400px) { .a { top: 0 } } @scope (.a) to (.b) { :scope { top: 0 } img { left: 0 } } @starting-style { .a { opacity: 0 } }
.x { @container (width > 1px) { top: 0 } @starting-style { opacity: 0 } left: 0 } @page :first { margin: 1in; @top-left { content: "a" } } @counter-style c { system: cyclic; symbols: "x" } @view-transition { navigation: auto } @zed a, b { c { d: e } } @zed;
@media screen { @page { margin: 0 } @font-face { font-family: b; src: url(c) } @keyframes k { to { top: 0 } } @property --p { syntax: "*"; inherits: true } } .y { @font-face { font-family: d; src: url(e) } top: 0 }`,
  // Characters.
  `/* é */ .é\\0000e9 x, .\\31 23, .a\\.b, #\\#c { --ünï: "ü\\"\\a" ; --\\61 b: \\{ ; content: "\\1F600 ok" ; font-family: Ünï, "a\\
b" } .😀 { --e: 😀; top: 0 } \r\n .crlf { top: 0;\r\n left: 0 }\f.ff { top: 0 }`,
];

/** Every known at-rule in every place, with a block and without one. */
const everywhere = AT_RULES.flatMap((name) => [`@${name} x;`, `@${name} {a:b}`, `@${name} x{top:0;a{top:0}}`].flatMap((rule) => [`${rule}z{top:0}`, `@media print{${rule}z{top:0}}`, `z{${rule}top:0}`, `z{@media print{${rule}top:0}}`, `@font-face{${rule};size-adjust:90%}`]));

/** What a rule or a declaration inside of a rule can start with. What comes after a wrong one shows how much of it was dropped. */
const starts = ["t(b)", "t()", "T(b) c", "--t(b)", "url(b)", 'url("b")', 'url(b"c)', "5", "5px", '"x"', '"x', "", "(b)", "[b]", "[b", "#1", "#a", ".", ".b", "*", "|b", "b|c", "/", "!", "%", "\\", "+", "+ b", ">", "~", "-", "--", "--y z", "b(", "b t()", "&t()", ":t()", "::t()", ":", "::", ":b", "@", "<", "<!--", "-->", ",", "b,", "b,,c", "b t(", "=", "?", "U+1", "/**/t()", "b:t()", "b :t()", "b:t() c", "b:", "b: c", "top:", "top:t()", "top :b", "b(c):d"]
  .flatMap((start) => [`a{${start}{--p:1}--q:1;--r:1;z{--s:1}}`, `@media print{${start}{--p:1}b{--q:1}c;d{--r:1}e{--s:1}}`, `a{${start};--q:1;--r:1}`]);

/** Short texts, each with one question. From the parts of CSS Syntax Level 3 and CSS Nesting Level 1 that say what happens to wrong text. */
export const edges = [
  // The end of the text closes everything.
  "a{--x: q/**/r ;--y:\"abc", "a{--x:\\", "a{--x:\"abc\\", "a{--x:'a\\\\", "a{--x:'a\\'", "a{--x:'", "a{--x:url(abc\\", "a{--x:url(abc\\)", "a{--x:url(a\\\\", "a{--x:url(", "a{--x:url( ", "a{--x:url(a ", "a{--x:u/*", "a{--x:u/**", "a{--x:u/*/", "a{--x:u/*\\", "a{--x:([{f(", "a{--x:([{f(;--y:1", "@media print{a{top:0", "a{top:0;b{left:0", "@font-face{font-family:a;src:url(b", "a{--x:1!important", "a{--x:1!", "a{--x:-", "a{--x:#", "a{--x:@", "a{--x:1e", "a{--x", "a{", "a", "@media", "@layer a", "@import url(data:text/css,", "@", "\\", "/", "/*", "<!-", "a{--x:url(a\"b\\", "a{--x:url(a\"b",
  // Damaged values.
  "a{--x:a)b;color:red}", "a{--x:\"a\nb;color:red;top:0}", "a{--x:(a]b);top:0}", "a{--x:[a)b];top:0}", "a{--x:{a)b};top:0}", "a{--x:url(a\"b);top:0}", "a{--x:url( a b );--z:1}", "a{--x:url(a(b);--z:1}", "a{--x:url(a'b;c)d;--z:1}", "a{--x:(\"a\n);--z:1}", "a{color:re)d;top:0}", "a{color:var(--x,\"a\n);top:0}", "a{--x:!;--y:!a;--z:a!b;top:0}", "a{--x:(!);--y:f(!a);--z:{!};top:0}", "a{--x:a!important!important;top:0}", "a{--x:a! /**/ IMPORTANT /**/ ;top:0}", "a{--x:!important;--y: !important;top:0 !important}", "a{top:0! important;left:0 !importanta;right:0 important}", "a{--x:!\\69mportant}",
  // Declarations and rules inside of a rule.
  "a{color:{x}left:0;top:0}", "a{color:red{};top:0}", "a{color:{};top:0}", "a{foo:{}top:0}", "a{foo:{};top:0}", "a{foo:bar{}top:0}", "a{--x:{a:b;c}d;top:0}", "a{--x:hover{top:1px};top:0}", "a{--x:hover{top:1px}top:0;left:0}", "a{--x:a)b{c}d;top:0}", "a{--x;top:0}", "a{--x{top:0}left:0}", "a{--x {}:b;top:0}", "a{--:1;top:0}", "a{--x :1;--y/**/:2;--z /**/ : 3}", "a{b;top:0}", "a{b c:d;top:0}", "a{top:0;;;left:0;:}", "a{:;top:0}", "a{::before{left:0}top:0}", "a{:hover{left:0}top:0}", "a{1px:2;top:0}", "a{*top:0;_top:0;top:1px}", "a{+top:0;top:1px}", "a{+ b{left:0}top:1px}", "a{> b{left:0}top:1px}", "a{&{left:0}top:1px;&{}}", "a{&:hover{top:0;}left:0;.c{top:0}}", "a{b{top:0}c{top:0}}", "a{b:c{top:0}d{top:0}left:0}", "a{b:hover,c:hover{top:0}left:0}", "a{top:0 b{left:0}right:0}", "a{top:0;b;c{left:0}right:0}", "a{top:;left:0}", "a{top: /**/;left:0}", "a{top:0;}}b{top:0}", "a{[b]{top:0}(c){top:0}left:0}", "a{{top:0}left:0}", "a{;{top:0}left:0}", "a{b]{top:0}left:0}", "a{b){top:0}left:0}", "a{TOP:2px;--A:1;--\\61:2;t\\6f p:1px;to\\p:0}", "a{<!-- top:0;--> left:0}", "a{<!-- b{top:0} --> left:0}",
  "a{--:hover{top:1px}top:0}", "a{--:1;top:0}", "a{--;top:0}", "a{--{top:0}left:0}", "a{-:b{top:0}left:0}",
  "@font-face{font-family:a;t{}size-adjust:90%;ascent-override:80%}", "@font-face{a{size-adjust:90%}}", "@font-face{a{};size-adjust:90%}", "@font-face{size-adjust:{}90%;ascent-override:80%}", "@font-face{--x:{};size-adjust:90%}", "@font-face{@media print{};size-adjust:90%}", "@font-face{@media;size-adjust:90%}", "@font-face{size-adjust:90%!important;ascent-override:80%}", "@font-face{a:b}size-adjust:90%}",
  // Rules at the top.
  "--:a{top:0}b{top:0}", "--{top:0}b{top:0}", "@media \"a\n{a{top:0}}@media url(a b){a{top:0}}@media a){a{top:0}}",
  "--x:hover{top:0}a{top:0}", "--x :a{top:0}b{top:0}", "--x/**/:{}b{top:0}", "--x a:b{top:0}c{top:0}", "x:hover{top:0}", "<!-- a{top:0} --> b{top:0}", "a <!-- b{top:0} c{top:0}", "@media print{<!-- a{top:0} --> b{top:0}}", "a{top:0}}b{top:0}c{top:0}", "}a{top:0}b{top:0}", ")a{top:0}b{top:0}", "]{}b{top:0}", "@media print{a{top:0}]b{top:0}c{top:0}}", "@media print{a{top:0}}}b{top:0}c{top:0}", "a;b{top:0}c{top:0}", ";a{top:0}b{top:0}", "@media print{a;b{top:0}c{top:0}}", "@media print{;a{top:0}b{top:0}}", "@media print{top:0;b{top:0}c{top:0}}", "@media print{top:0}", "{top:0}b{top:0}", "/**/{top:0}b{top:0}", "(a{b}c){top:0}d{top:0}", "a[b='{']{top:0}", "a[b={}]{top:0}c{top:0}", "a:is(b{}){top:0}c{top:0}", "a\"b\n{top:0}c{top:0}", "a url(b\"c){top:0}d{top:0}", "a,{top:0}b{top:0}", "a!{top:0}b{top:0}",
  // At-rules.
  "@media{a{top:0}}@media ({a{top:0}}", "@media (a]b){a{top:0}}", "@media \"a\n{a{top:0}}", "@media a;b{a{top:0}}", "@media print;a{top:0}", "@media (a;b){a{top:0}}", "@media f({}){a{top:0}}b{top:0}", "@media print{@layer a;b{top:0}}", "@media print{@import url(data:text/css,);b{top:0}}", "@media print{@namespace a url(b);b{top:0}}", "@media print{@supports (top:0){@layer{a{top:0}}}}", "@MEDIA print{a{top:0}}@m\\65 dia print{b{top:0}}", "@supports (top:0){a{top:0}}@supports foo{a{top:0}}@supports{a{top:0}}@supports (top:0);b{top:0}", "@font-face x{font-family:a}@font-face;@font-face/**/{font-family:a;src:url(b)}", "@font-face{font-family:a;src:url(b);foo:1;a{top:0}c:d;@media print{}size-adjust:90%}", "@font-face{font-family:a;src:url(b){}size-adjust:90%;ascent-override:80%}", "@property --a{syntax:\"*\";inherits:false;b{}}@property a{syntax:\"*\";inherits:false}@property --b{}", "@charset \"a\";@namespace a url(b);@import url(data:text/css,);", "@import url(data:text/css,);@layer a;@import url(data:text/css,);a{}@import url(data:text/css,);", "@import url(data:text/css,){}a{top:0}", "@import{}a{top:0}", "@zed;@import url(data:text/css,);", "@layer a{}@import url(data:text/css,);", "@zed{a{}}b{top:0}", "@zed a{b;c}d{top:0}", "@-x-y{a{}}@--z{a{}}b{top:0}", "@ media print{a{top:0}}b{top:0}", "@media/**/print{a{top:0}}", "a{@media print;top:0}", "a{@zed;top:0}", "a{@zed x{b}top:0}", "a{@page{}top:0}", "a{@keyframes x{}top:0}", "a{@layer x;top:0}", "a{@import url(b);top:0}", "a{@media print{top:0;b{top:0}}}", "a{@media print{@font-face{font-family:b;src:url(c)}top:0;@layer d;left:0}}", "a{@supports (top:0){@media print{left:0}}}", "a{@media print{<!-- }top:0}",
  // The Kelvin sign is no k.
  "a{bac\u212aground-color:red;top:0}", "a{BACKGROUND-COLOR:red;bac\\212a ground:red}", "@\u212aeyframes a{}@KEYFRAMES b{}b{top:0}",
  // Names of layers and of keyframes.
  "@layer a.b,c;@layer a . b{}@layer initial{}@layer{}@layer a,b{}@layer;@layer a.initial;", "@layer a]{}@layer a/**/.b{}@layer a.b/**/{}@layer /**/a,/**/b;@layer a b{}@layer a./**/b{}", "@layer a,;@layer ,a;@layer a.;@layer .a;@layer a..b;@layer a.5;@layer 5;@layer \"a\";@layer a!;", "@layer --a{}@layer default{}@layer a\\.b{}@layer \\31{}@layer A.a;@layer a.\\69nitial{}@layer none{}@layer a(){}", "@layer a{top:0;b{top:1px}}a{@layer b{top:0}@layer{left:0}@layer c.d{right:0}@layer e,f{top:1px}}",
  "@keyframes \"x y\"{}@keyframes none{}@keyframes \"none\"{}@keyframes initial{}@keyframes{}@keyframes a b{}@keyframes --a{}@KEYFRAMES b{}@keyframes \"initial\"{}@keyframes default{}", "@keyframes revert-rule{}@keyframes revert{}@keyframes unset{}@keyframes inherit{}@keyframes revert-layer{}@keyframes NONE{}@keyframes auto{}", "@keyframes a/**/{}@keyframes \"a\" b{}@keyframes a;@keyframes ''{}@keyframes 5{}@keyframes a.b{}@keyframes \"a\\\nb\"{}@keyframes \"\\\"\\61 \"{}@keyframes \\61 b{}", "@keyframes a{b{c;d{}e:f}g}h{top:0}",
  "@media print,(a]b){a{top:0}}@media (a]b),print , screen{a{top:0}}@media f(a,b]),print{a{top:0}}@media print,{a{top:0}}@media ,a]{a{top:0}}",
  "a:is(b}){top:0}a:is(b},c){top:0}a:not(b}){top:0}a:where(\"b\n){top:0}[a}]{top:0}a:is(b){top:0}", "c{a:is(b}){top:0}&:not(b}){top:0}left:0}",
  // Tokens.
  "a{--x:\"\\a\nb\";--y:\"\\00000a\nb;c\";--z:1}", "a{--x:\"\\0000a1\nb;c\";--z:1}", "a{--x:\"\\g\nb;c\";--z:1}", "@keyframes \"\\61\nb\"{}",
  "a{--x:1url(a\"b);--y:1e3url(a\"b);--z:1}", "a{--x:-url(a\"b);--y:url (a\"b\");--z:1}", "a{--x:u\\72l(a\"b);--y:URL(a\"b);--z:1}", "a{--x:url(/*);--y:*/)}", "a{--x:/*url(*/;--y:\"/*\";--z:'*/'}", "a{--x:url(a\\)b;c);--y:1}", "a{--x:url(a\\\nb;c);--y:1}", "a{--x:url( \"a\" );--y:url(  a  );--z:url()}", "a{--x:url(\"a\"b);--y:1}", "a{--x:\\\nb;--y:1}", "a{\\\n--x:1;--y:1}", "a{--x:#\\\n;--y:#1a;--z:# a}", "a{--x:@a;--y:@ ;--z:@{}}", "a{--x:-->;--y:<!--;--z:--}", "a{--x:<!-;--y:->;--z:\\-->}", "a{--x:1-->;--y:a-->}", "a{--x:+.5e+3px;--y:-.a;--z:.}", "a{--x:\"\\", "a{\0:0;--\0:\0;--y:\\0 }", "a{--x:\\110000 ;--y:\\d800 ;--z:\\1234567}", "a{--\\1F600:1;--\\1F600 a:2;--😀:3}", "\ufeffa{top:0}", "\ufeff\ufeffa{top:0}b{top:0}", " \ufeffa{top:0}", "a{--x:\u0001;--y:url(\u0001);--z:url(\u007f);--w:url(\t);--v:url(\u000b)}", "a\r\nb{--x:\"a\\\r\nb\";--y:\"a\rb\";--z:1\f}",
  "", " ", "/**/", ";", "{", "}", "{}", "(", "'", "@{}", "@;", "a{}", "a{;}", "a{ }", "@media print{}", "@layer{}",
  // Many brackets, but not too many.
  `a{--x:${"(".repeat(200)}${")".repeat(200)}}`, `a{--x:${"{[(".repeat(80)}`, `${"a{".repeat(100)}top:0`, `${"@media print{".repeat(100)}a{top:0}`,
  ...everywhere, ...starts,
];
