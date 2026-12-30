// Records which small files Chromium loads as an SVG file in an <img>, for document_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   SEED=1 N=1000 node pkg/svg/testdata/capture_xml.mjs OUT.txt    (from the root of the repository)
//
// The files are put together at random, and many of them have a mistake. Each line has 1 for a file that loads or 0, and the file. ^ stands for the end of a line.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright');
let state = Number(process.env.SEED ?? 1); const random = (n) => { state = (Math.imul(state, 1103515245) + 12345) >>> 0; return Math.floor(((state >>> 8) / 16777216) * n); };
const pick = (list) => list[random(list.length)]; const some = (list, most) => Array.from({ length: random(most + 1) }, () => pick(list)).join('');
const SVG = 'http://www.w3.org/2000/svg', LINK = 'http://www.w3.org/1999/xlink', XML = 'http://www.w3.org/XML/1998/namespace', XMLNS = 'http://www.w3.org/2000/xmlns/';
const SAID = [' version="1.0"', ' version="1.0"', ' version="1.0"', " version = '1.1'", ' version="1."', ' version="1.x"', ' version="2.0"', ' version="1&#46;0"', ' encoding="utf-8"', " encoding='UTF-8'", ' encoding=""', ' encoding="us-ascii"', ' standalone="no"', ' standalone="yes"', ' standalone="YES"', ' foo="1"', ' '];
const declared = () => (random(3) ? `<?xml version="1.0"${pick(['', '', ' encoding="utf-8"', " encoding = 'utf-8' ", ' standalone="no"'])}${pick(['', '', ' standalone="yes"', ' encoding="utf-8"', ' foo="1"'])}?>` : `<?xml${some(SAID, 3)}?>`);
const OUTSIDE = [' PUBLIC "-//W3C//DTD SVG 1.1//EN" "a.dtd"', " PUBLIC '-//W3C' 'a>b'", ' PUBLIC "a"', ' PUBLIC "a""b"', ' PUBLIC "a{}" "b"', ' PUBLIC', ' SYSTEM', ' SYSTEM "a.dtd"', " SYSTEM 'a\"b'", ' SYSTEM"a"', ' public "a" "b"', ' junk', ' "a"', ' '];
const typed = () => `<!DOCTYPE${pick([' ', ' ', ' ', ' ', '^', ''])}${pick(['svg', 'svg', 'svg', 'html', 'a:b', ':', '1', ''])}${random(3) ? pick(OUTSIDE) : some(OUTSIDE, 2)}${pick(['', '', ' '])}>`;
const ADDRESS = [SVG, LINK, XML, XMLNS, 'urn:a', 'urn:a', 'urn:b', ''];
const NAMED = [' a="1"', ' b="1"', ' x:a="1"', ' y:a="1"', ' x:b="1"', ' xml:a="1"', ' xml:space="preserve"', ' xmlns:a="urn:a"', ' z:a="1"', ' _="1"', ' a:="1"', ' :a="1"', ' :="1"', ' a = "&lt;"', ' a="&b;"', ' c="1>2"', " d='\"'"];
const bound = () => pick([() => ` xmlns:x="${pick(ADDRESS)}"`, () => ` xmlns:y="${pick(ADDRESS)}"`, () => ` xmlns:xml="${pick(ADDRESS)}"`, () => ` xmlns:xmlns="${pick(ADDRESS)}"`, () => ` xmlns="${pick(ADDRESS)}"`])();
const attributes = () => { let out = random(2) ? ' xmlns:x="urn:a" xmlns:y="urn:a"' : random(2) ? ' xmlns:x="urn:a" xmlns:y="urn:b"' : ''; if (!random(4)) out += bound(); return out + some(NAMED, 3); };
const ANY = ['<!-- a -->', '<!---->', '<!-- - -->', '<!--->', '<?a b?>', '<?a?>', '<?a:b c?>', '<?xml-stylesheet a?>', '<?Xml a?>', '<?a', '^', ' '];
const part = (deep) => pick([() => pick(ANY), () => pick(['a', '&amp;', '&#65;', '&#x0;', '&#X41;', '&amp', '<![CDATA[<]]>', '<![CDATA[]]]]>', '<![cdata[a]]>', ']]>', '>']), () => { const name = pick(['g', 'g', 'rect', 'x:g', 'y:g', 'xml:g', 'xmlns:g', 'z:g', 'a.b', '-a', 'g:']); return deep > 2 || random(2) ? `<${name}${attributes()}${pick(['', ' '])}/>` : `<${name}${attributes()}>${inside(deep + 1)}</${random(12) ? name : 'g'}${pick(['', '', ' '])}>`; }])();
const inside = (deep) => Array.from({ length: random(3) }, () => part(deep)).join('');
const damage = (text) => { const at = random(text.length); return pick([() => text.slice(0, at) + text.slice(at + 1), () => text.slice(0, at) + text[at] + text.slice(at), () => text.slice(0, at) + pick([...'<>/"\'=&;:!?-[] a1']) + text.slice(at + 1), () => text.slice(0, at)])(); };
const file = () => {
  const root = random(15) ? 'svg' : pick(['x:svg', 'g', 'html']);
  const text = (random(3) ? '' : declared()) + (random(4) ? '' : pick(ANY)) + (random(3) ? '' : typed()) + (random(6) ? '' : pick(ANY)) + `<${root}${random(25) ? ` xmlns="${SVG}"` : ''}${random(3) ? '' : attributes()}>${inside(0)}</${root}>` + (random(8) ? '' : pick([...ANY, 'a', '<g/>', '<!DOCTYPE svg>']));
  return random(4) ? text : damage(text);
};
// With ADDRESSES=1: addresses of namespaces with each character at several places, and names of a DOCTYPE. Characters are written as references where they have to be.
const written = (text) => [...text].map((c) => ('"<&^'.includes(c) || c > '~' ? `&#${c.codePointAt(0)};` : c)).join('');
const addresses = [...Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)), 'é', '漢'].flatMap((c) => [`urn:a${c}b`, `${c}b`, `urn:${c}`, `http://a${c}b/c`, `http://a/b${c}`, `http://a/b?c${c}`, `http://a/b#c${c}`]);
addresses.push('http://[::1]/a', 'http://[::1]:80/a', 'http://[a]/b', 'http://[/b', 'http://a]/b', 'urn:%41', 'urn:%4', 'urn:%zz', 'a%20b', '1:a', 'a1:b', ':a', '://a', 'http:', 'http://', 'http:///a', '//a', '///a', 'http://a:b/', 'http://a:/', 'http://a:99999999999/', 'http://a@b@c/', 'http://a:b@c:1/', '#a#b', '#', '?', '??', '.', '..', '/', 'a//b', 'a:', '  ', ' urn:a', 'urn:a ');
const listed = [...addresses.flatMap((a) => [`<svg xmlns="${SVG}" xmlns:x="${written(a)}"/>`, `<svg xmlns="${SVG}"><g xmlns="${written(a)}"/></svg>`]), ...['a::b', 'a:b:c', ':a', 'a:', '::', 'a.b', 'a-b', '-a', '.a', '1a', 'é', 'a+b'].flatMap((n) => [`<!DOCTYPE ${n}><svg xmlns="${SVG}"/>`, `<!DOCTYPE ${n} SYSTEM "a"><svg xmlns="${SVG}"/>`])];
const all = process.env.ADDRESSES ? listed : []; const seen = new Set(); while (!process.env.ADDRESSES && all.length < Number(process.env.N ?? 1000)) { const text = file(); if (!seen.has(text)) { seen.add(text); all.push(text); } }
const browser = await chromium.launch({ executablePath: process.env.CHROME }); const page = await browser.newPage(); const out = [];
for (let i = 0; i < all.length; i += 200) {
  const some = all.slice(i, i + 200);
  const loads = await page.evaluate((list) => Promise.all(list.map((text) => new Promise((done) => { const image = new Image(); image.onload = () => done(1); image.onerror = () => done(0); image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text.replaceAll('^', '\n')); }))), some);
  some.forEach((text, k) => out.push(`${loads[k]} ${text}`));
}
writeFileSync(process.argv[2], out.join('\n') + '\n'); console.log(`${out.length} files, ${out.filter((l) => l[0] === '1').length} load, ${browser.version()}`); await browser.close();
