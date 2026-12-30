// What is asked of URL and URLSearchParams: https://url.spec.whatwg.org/. The answers of Chrome are in ../../observed-url.json, see record.mjs.

/** [address, base] or [address, base, part to write, value]. No base is null. */
const CHOSEN = [
  // Whole addresses, and what is left out of them.
  ["https://example.com", null], ["HTTPS://EXAMPLE.com:443/a/../b/./c", null], ["http://user:pa%20ss@example.com:8080/a b?c d#e f", null], ["http://example.com:80", null], ["http://example.com:0443/", null], ["https://example.com:80/", null],
  ["ftp://example.com:21/x", null], ["ws://example.com:80", null], ["wss://example.com:443/s?a", null], ["http://example.com:65535", null], ["http://example.com:65536", null], ["http://example.com:a", null], ["http://example.com:", null], ["  http://example.com/\t a\n ", null],
  ["http:example.com", null], ["http:/example.com", null], ["http:///example.com", null], ["http:\\\\example.com\\a\\b", null], ["https://", null], ["https://?a", null], ["http://a@", null], ["http://@example.com", null], ["http://:@example.com", null], ["http://a:b@c:d@example.com", null], ["http://a@b@c", null],
  ["", null], ["a", null], ["/a", null], ["//a", null], ["1http://a", null], ["a b://c", null],
  // Relative ones.
  ...["", "a", "./a", "../a", "../../../a", "/a", "//host/a", "?q", "#f", "?q#f", "a?b/../c", "a/", "a/..", "a/.", ".", "..", "/", "http:a", "https:a", "http://x", "\\a", "/\\host\\a", "a:b", ":a", "%2e%2E/a", ".%2e", "%2e", "a;b=c", "a//b", "//", "///a"].map((address) => [address, "http://u:p@example.com:81/one/two/three?old#gone"]),
  ...["a", "/a", "../a", "?q", "//h", "C:/a", "C|/a", "/C:/x", "\\a", "", "#f", "//localhost/a", "///a", "//C:/a"].map((address) => [address, "file:///C:/dir/file.txt?old"]),
  ...["a", "/a", "..", "/..", "//h", "?q", "#f", ""].map((address) => [address, "foo://host/a/b"]), ...["a", "/..", "//..", "/.//a"].map((address) => [address, "foo:/a/b"]),
  ...["#f", "", "a", "?q", "a#f", "/"].map((address) => [address, "data:text/plain,hello?x"]), ["a", "not an address"], ["https://a.b/c", "not an address"], ["a", ""],
  // file:
  ["file:", null], ["file:a", null], ["file:/a", null], ["file://a/b", null], ["file:///a/b", null], ["file:////a", null], ["file://localhost/a", null], ["file:c:\\a\\b", null], ["file:///c|/a", null], ["file:///C:/..", null], ["file:///C:/../..", null], ["file:///C:", null], ["file://C:/a", null], ["file://a:80/", null], ["file://u@a/", null], ["file:///a/../../b", null], ["file://1.2/", null],
  // data: and others that are one text.
  ["data:,", null], ["data:text/html,<p class=\"a\">é 'b'</p>?x=<y>#z z", null], ["data:text/plain;base64,SGVsbG8=", null], ["data: a b ", null], ["data:a  #b", null], ["data:a ?b", null], ["data:%zz%41", null], ["data:/a/../b", null], ["data://host/a/../b c", null], ["mailto:A@B.c?subject=a b", null], ["javascript:alert(1)//x", null], ["about:blank", null], ["about:blank#a", null], ["tel:+1 2", null], ["urn:isbn:1", null],
  ["blob:https://example.com/id", null], ["blob:http://a:81/id", null], ["blob:null/id", null], ["blob:file:///a", null], ["blob:ftp://a/b", null], ["blob:blob:https://a/b", null], ["blob:a", null], ["blob:d3958f5c", null],
  ["foo://A.B/C", null], ["foo://a b/", null], ["foo://%zz é/", null], ["foo://é%41/É", null], ["foo://h:80/", null], ["foo://h:99999", null], ["foo:///a", null], ["foo://:80", null], ["foo://u:p@h/", null], ["foo://u@/", null], ["foo:/a//b", null], ["foo:/.//b", null], ["foo:/a/..//b", null], ["foo://h\\a", null], ["foo://a^b", null], ["foo://a|b", null], ["foo://[::1]", null], ["foo://1.2.3", null], ["foo://%", null], ["foo+b.-1:x", null],
  // Percent signs, and what is written with them.
  ["http://a/%", null], ["http://a/%4", null], ["http://a/%41%zz%2F%2f", null], ["http://a/é/\u{1f600}/\ud800/x", null], ["http://a/ \"#<>?`{}|\\^~[]'!$&()*+,;=:@", null], ["http://a/?\"'<>`{}|\\^~[]!$&()*+,;=:@/? é", null], ["http://a/# \"'<>`{}|\\^~[]!$&()*+,;=:@/?# é", null], ["foo:/a?\"'<>`^{|}", null], ["foo:\"'<>`^{|} é\u007f\u0001", null], ["http:// \"#x", null], ["http://\"'<`^{|}é/:p@a/", null], ["http://\"'`{}![]$&()*+,;=|\\:\"'`{}$&()*+,;=é@a/", null], ["http://a/%2e%2E/b/%2e/c", null], ["http://a/b/%2e%2e%2f", null],
  // Hosts.
  ["http://1.2.3.4", null], ["http://1.2.3", null], ["http://1", null], ["http://0x7f.1", null], ["http://0177.0.0.01", null], ["http://4294967295", null], ["http://4294967296", null], ["http://1.2.3.256", null], ["http://256.1", null], ["http://1.2.3.4.5", null], ["http://1.2.3.4.", null], ["http://1..2", null], ["http://a.1", null], ["http://a.0x", null], ["http://a.0xg", null], ["http://09", null], ["http://0x", null], ["http://1e3", null], ["http://%31.2", null], ["http://a.b.1.", null],
  ["http://[::1]", null], ["http://[1:2:0:0:5:0:0:0]:80/", null], ["http://[2001:DB8::0:1]", null], ["http://[1:2:3:4:5:6:7:8]", null], ["http://[1:2:3:4:5:6:7]", null], ["http://[1:2:3:4:5:6:7::]", null], ["http://[::1:2:3:4:5:6:7:8]", null], ["http://[::1.2.3.4]", null], ["http://[::1.2.3]", null], ["http://[::01.2.3.4]", null], ["http://[1::2::3]", null], ["http://[::12345]", null], ["http://[::g]", null], ["http://[::]", null], ["http://[:1]", null], ["http://[1:]", null], ["http://[::1", null], ["http://[::1]a", null], ["http://[::1%25eth0]", null], ["http://[1:0:3:0:5:0:7:0]", null], ["http://[::ffff:1.2.3.4]", null],
  ["http://a.", null], ["http://a..b", null], ["http://.a", null], ["http://.", null], ["http://..", null], ["http://a_b", null], ["http://-a-", null], ["http://a!b$c&d'e(f)g*h+i,j;k=l~m", null], ["http://a\"b", null], ["http://a`b", null], ["http://a{b}", null], ["http://a%b", null], ["http://a%41", null], ["http://a%20b", null], ["http://a%00b", null], ["http://a<b", null], ["http://a|b", null], ["http://a^b", null], ["http://a]b", null], ["http://a\u007fb", null], ["http://%ff", null], ["http://a%2fb", null], ["http://a%3a80", null], [`http://${"a".repeat(64)}.b`, null], [`http://${"a.".repeat(130)}b`, null],
  ["http://xn--mnchen-3ya.de", null], ["http://XN--mnchen-3YA.de", null], ["http://xn--a", null], ["http://xn--", null], ["http://a.xn--zz-", null], ["http://xn--a-b.c", null], ["http://xn--1", null],
  // Writing to a part.
  ...[["protocol", "http"], ["protocol", "http:x"], ["protocol", "foo"], ["protocol", "file"], ["protocol", "1a"], ["protocol", ""], ["protocol", "FTP"], ["username", "a b@:/é"], ["username", ""], ["password", "a:b@"], ["password", ""], ["host", "b"], ["host", "b:9"], ["host", "b:"], ["host", ":9"], ["host", ""], ["host", "b/c"], ["host", "b?c"], ["host", "a b"], ["host", "[::1]:3"], ["host", "b:9x"], ["host", "b:x"], ["host", "b:99999"], ["host", "B\\c"], ["host", "x@y"], ["host", "1.2"], ["hostname", "c"], ["hostname", "c:9"], ["hostname", ""], ["hostname", "a#b"], ["hostname", "[::2]"], ["port", "443"], ["port", "9"], ["port", "9x"], ["port", "x"], ["port", ""], ["port", "99999"], ["port", " 9"], ["port", "0"], ["port", "0009"], ["port", 7], ["port", "8/3"], ["pathname", "a"], ["pathname", "/a/../b?c#d"], ["pathname", ""], ["pathname", "\\a b"], ["pathname", "//x"], ["search", "a b"], ["search", "?"], ["search", ""], ["search", "??x#y'"], ["search", "\ta\n"], ["hash", "a b"], ["hash", "#"], ["hash", ""], ["hash", "##`<"], ["href", "a"], ["href", "ftp://z/?n=1"]].map(([part, value]) => ["https://u:p@a:8/x/y?q=1#h", null, part, value]),
  ...[["protocol", "https"], ["host", "b"], ["host", ""], ["host", "b:80"], ["host", "localhost"], ["host", "C|"], ["hostname", "c/d"], ["port", "9"], ["username", "x"], ["pathname", "C|/a"], ["pathname", ""], ["pathname", "a"]].map(([part, value]) => ["file://h/x/y", null, part, value]), ["file:///x", null, "protocol", "http"], ["https://a/", null, "protocol", "file"], ["file://C:/a", null, "host", "x"],
  ...[["protocol", "bar"], ["protocol", "http"], ["host", ""], ["host", "a b"], ["host", "é"], ["host", "/"], ["hostname", "x:1"], ["port", "80"], ["pathname", ""], ["pathname", "//a"], ["pathname", ".."], ["pathname", "a"], ["username", "z"]].map(([part, value]) => ["foo://h/a", null, part, value]),
  ...[["host", ""], ["host", "h"], ["host", "/"], ["pathname", ""], ["pathname", "//a"], ["port", "1"], ["username", "z"], ["search", "x"]].map(([part, value]) => ["foo:/a", null, part, value]),
  ...[["host", "h"], ["pathname", "/z"], ["search", "é'"], ["hash", "#1"], ["protocol", "x"], ["protocol", "https"], ["port", "1"], ["search", ""], ["hash", ""]].map(([part, value]) => ["data:a b  ?q#h", null, part, value]),
];
const BITS = ["http:", "https:", "file:", "ftp:", "ws:", "foo:", "data:", "blob:", "mailto:", "/", "/", "//", "///", "\\", "?", "#", "@", ":", ".", "..", "/../", "/./", "%2e", "%2E%2e", "%", "%41", "%zz", "%C3%A9", "a", "b", "EXAMPLE", "example.com", "localhost", "C:", "c|", "C|/", "[::1]", "[1:2::3.4.5.6]", "[::", "]", "1.2.3.4", "0x7f.1", "256", "0300.1", "09", ":80", ":443", ":21", ":8080", ":99999", " ", "\t", "\n", "\"", "<", ">", "`", "{", "}", "|", "^", "'", "é", "\ud800", "&", "=", "+", ";", ",", "~", "!", "$", "*", "(", ")", "_", "-", "\0", "\x7f", "user"];
const BASES = [null, null, "http://u:p@h.x:81/a/b?q#f", "https://example.com", "file:///C:/a/b", "file://host/x/y", "foo://h/a/b", "foo:/a/b", "mailto:x", "data:a,b?c#d", "ws://h/../x"];
const PARTS = ["href", "origin", "protocol", "username", "password", "host", "hostname", "port", "pathname", "search", "hash"];
/** Addresses of random pieces, the same ones for the same number. https://en.wikipedia.org/wiki/Linear_congruential_generator */
export function* mixed(seed) {
  const next = (below) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0), Math.floor((seed / 2 ** 32) * below));
  const text = () => Array.from({ length: 1 + next(8) }, () => BITS[next(BITS.length)]).join("");
  for (;;) {
    const one = [text(), BASES[next(BASES.length)]];
    yield next(3) > 0 ? one : [...one, PARTS[next(PARTS.length)], text()];
  }
}
/** Names in other scripts, on their own. More than PLAIN_LETTERS in src/address.ts has. */
const LETTERS = ["a", "z", "0", "-", ".", "É", "\u00e0", "\u00f6", "\u00ff", "\u00f8", "\u0430", "\u044f", "\u0451", "\u045f", "\u0416", "\u3042", "\u3096", "\u30a1", "\u30fc", "\u4e00", "\u6f22", "\u9fff", "\uac00", "\ud7a3", "xn--", "\u00df", "\u03c2", "\u0301", "\u3002"];
export function* names(seed) {
  const next = (below) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0), Math.floor((seed / 2 ** 32) * below));
  for (;;) yield [`https://${Array.from({ length: 1 + next(9) }, () => LETTERS[next(next(3) ? LETTERS.length - 5 : LETTERS.length)]).join("")}/`, null];
}
const NAMED = [
  "\u0442\u0435\u0441\u0442", "\u0422\u0415\u0421\u0422.ru", "b\u00fccher.example", "B\u00dcCHER.example", "%D1%82%D0%B5%D1%81%D1%82", "\u65e5\u672c\u8a9e.jp", "\ud55c\uad6d.kr", "a\u00e9b\u00e8", "\u00e9-", "-\u00e9", "\u00e9..a", "\u00e9.", "\u00e9 a", "\u00e9*", "\u00e9.1", "1.\u00e9", "ab--\u00e9",
  "xn--e1aybc", "XN--E1AYBC", "xn--bcher-kva.example", "xn--wgv71a119e", "xn--", "xn--a", "xn--a-", "xn--abc-", "xn--e1aybc.xn--", "xn--zzzzzz", "xn--99999999", "xn--ls8h", "xn--BCHER-KVA", "a.xn--\u00e9", "\u00e9".repeat(70), "a".repeat(70), "stra\u00dfe", "\ud83d\ude00", "e\u0301",
].map((name) => [`https://${name}/a`, null]);
export const CASES = [...CHOSEN, ...mixed(1).take(600), ...NAMED, ...names(1).take(100)];

/** What all parts say, in a line. An error is its name. Runs in the page too, so it uses nothing from around it. */
export function answerTo([address, base, part, value], URL) {
  const parts = ["href", "origin", "protocol", "username", "password", "host", "hostname", "port", "pathname", "search", "hash"];
  const named = (run) => {
    try {
      return run();
    } catch (error) {
      if (error.name !== "TypeError") throw error;
      return error.name;
    }
  };
  const url = named(() => (base === null ? new URL(address) : new URL(address, base)));
  if (typeof url === "string") return url;
  const written = part === undefined ? "" : (named(() => void (url[part] = value)) ?? "");
  return [written, ...parts.map((name) => url[name]), JSON.stringify([...url.searchParams])].join(" | ");
}

const list = (code) => `(() => { ${code} })()`;
/** Code, and what it gives as JSON. Written down before the recording. */
export const PROGRAMS = [
  ["[...new URLSearchParams('?a=1&b=2&a=%zz&&=x&y&c+d=e+f%2B&g=h=i&%C3%A9=%ff')]", [["a", "1"], ["b", "2"], ["a", "%zz"], ["", "x"], ["y", ""], ["c d", "e f+"], ["g", "h=i"], ["é", "\ufffd"]]],
  ["String(new URLSearchParams([['a b', 'é~!*()\\'-._'], ['&=', '\\ud800+/?#']]))", "a+b=%C3%A9%7E%21*%28%29%27-._&%26%3D=%EF%BF%BD%2B%2F%3F%23"],
  ["[new URLSearchParams({ b: 1, a: null, 2: undefined }), new URLSearchParams(new URLSearchParams('x=1')), new URLSearchParams(), new URLSearchParams(null), new URLSearchParams(undefined), new URLSearchParams(5), new URLSearchParams('??a'), new URLSearchParams(new Map([['m', 1]])), new URLSearchParams(['ab', 'cd'].map((t) => [...t]))].map(String)", ["2=undefined&b=1&a=null", "x=1", "", "null=", "", "5=", "%3Fa=", "m=1", "a=b&c=d"]],
  ["[[['a']], [['a', 'b', 'c']], ['ab'], [1], { [Symbol.iterator]: 1 }].map((given) => { try { return String(new URLSearchParams(given)); } catch (error) { return error.name; } })", ["TypeError", "TypeError", "TypeError", "TypeError", "TypeError"]],
  [list("const p = new URLSearchParams('a=1&b=2&a=3&c'); const said = [p.size, p.get('a'), p.get('z'), p.getAll('a'), p.getAll('z'), p.has('a'), p.has('a', '3'), p.has('a', 4), p.has('a', undefined)]; p.append('d', 5); p.set('a', 9); p.set('e', 'f'); p.delete('b'); p.delete('c', 'x'); return [...said, String(p), p.size];"), [4, "1", null, ["1", "3"], [], true, true, false, true, "a=9&c=&d=5&e=f", 4]],
  [list("const p = new URLSearchParams('z=1&\\u{1f600}=2&\\uffff=3&a=4&z=0&B=5'); p.sort(); return [...p.values()];"), ["5", "4", "1", "0", "2", "3"]],
  [list("const p = new URLSearchParams('a=1&b=2&c=3'), said = []; p.forEach(function (value, name, all) { said.push(value, name, all === p, this.x); }, { x: 7 }); for (const [name] of p) { said.push(name); p.delete(name); } return [...said, String(p)];"), ["1", "a", true, 7, "2", "b", true, 7, "3", "c", true, 7, "a", "c", "b=2"]],
  [list("const p = new URLSearchParams('a=1'), i = p.entries(); return [Object.prototype.toString.call(i), Object.prototype.toString.call(p), i[Symbol.iterator]() === i, i.next(), i.next(), p.entries === p[Symbol.iterator], [...p.keys()], typeof i.map];"), ["[object URLSearchParams Iterator]", "[object URLSearchParams]", true, { value: ["a", "1"], done: false }, { done: true }, true, ["a"], "function"]],
  // The two follow each other.
  [list("const u = new URL('http://a/?x=1&y= 2'); const p = u.searchParams; const said = [p === u.searchParams, u.search]; p.append('z', 'é \\''); said.push(u.href); p.delete('q'); u.search = '?n=1'; said.push(String(p)); u.href = 'http://b/?m'; said.push(String(p), p.size); p.delete('m'); said.push(u.href); u.search = ''; p.set('k', ''); return [...said, u.href];"), [true, "?x=1&y=%202", "http://a/?x=1&y=+2&z=%C3%A9+%27", "n=1", "m=", 1, "http://b/", "http://b/?k="]],
  ["[URL.canParse('a'), URL.canParse('a', 'http://b'), URL.canParse('http://[')," + " URL.parse('a'), URL.parse('a', 'http://b/c/d').href, URL.parse('http://a') instanceof URL]", [false, true, false, null, "http://b/c/a", true]],
  ["[String(new URL('http://a')), JSON.stringify({ u: new URL('http://a/b') }), new URL(new URL('c', 'http://a/b')).href, new URL('d', new URL('http://a/b/')).href, Object.prototype.toString.call(new URL('http://a')), new URL('http://a', undefined).href]", ["http://a/", '{"u":"http://a/b"}', "http://a/c", "http://a/b/d", "[object URL]", "http://a/"]],
  ["[() => new URL(), () => URL('http://a'), () => new URL('a'), () => URLSearchParams(), () => new URLSearchParams().get(), () => new URLSearchParams().append('a'), () => new URLSearchParams().forEach(), () => URL.canParse(), () => { new URL('http://a').href = 'b'; }, () => { 'use strict'; new URL('http://a').origin = 'b'; }].map((run) => { try { run(); return 'none'; } catch (error) { return error.name; } })", Array.from({ length: 10 }, () => "TypeError")],
  ["(() => { try { new URL('a b'); } catch (error) { return error.message; } })()", "Failed to construct 'URL': Invalid URL"],
  ["[URL.length, URL.name, URLSearchParams.length, URL.canParse.length, webkitURL === URL, URLSearchParams.prototype.delete.length, URLSearchParams.prototype.append.length]", [1, "URL", 0, 1, true, 1, 2]],
  ["[(() => { const all = []; for (const name in new URL('http://a')) all.push(name); return all.sort().join(' '); })(), Object.keys(new URL('http://a')), Object.keys(URLSearchParams.prototype).sort().join(' '), Object.keys(URL).sort().join(' ')]", ["hash host hostname href origin password pathname port protocol search searchParams toJSON toString username", [], "append delete entries forEach get getAll has keys set size sort toString values", "canParse createObjectURL parse revokeObjectURL"]],
];
