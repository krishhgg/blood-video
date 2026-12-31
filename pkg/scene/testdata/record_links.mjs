// Records which links a page paints as visited when nobody has been anywhere but on this page, for tags_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_links.mjs > pkg/scene/testdata/links.tsv
//
// Each line has the address of the page, the `href` as JSON, and "visited" or "link", by the colour of a pixel. A page
// itself cannot read that. There is no network: the addresses are answered here.
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { decode } from "../../../tools/reference/lib/compare.mjs";

const hrefs = [
  "", " ", "   ", "\t", "\n", "\r\n", "\u0000", "\u001f ", "\u00a0", "#", " # ", "#a", "#b", "?", "?a=1", "?a=1#a", "?b=2", "/", ".", "./", "..", "index.html", "page/", "/film/index.html", "/film/index.html?a=1", "/film/", "INDEX.html", "%69ndex.html", "other", "/other",
  "http://video.test/film/index.html", "http://video.test/film/index.html?a=1", " HTTP://VIDEO.test:80/film/./index.html?a=1 ", "h\nttp://video.test/film/\tindex.html?a=1", "//video.test/film/index.html?a=1", "http:index.html?a=1", "http:/film/index.html?a=1",
  "https://video.test/film/index.html?a=1", "http://video.test/film/index.html?a=1#a", "https://example.com/", "//example.com", "mailto:a@b.c", "tel:1", "javascript:void(0)", "about:blank", "data:,a", "http://", "http://[",
];
const browser = await launch();
for (const address of ["http://video.test/film/index.html", "http://video.test/film/index.html?a=1", "http://video.test/film/index.html?a=1#a", "http://video.test/film/index.html#", "http://video.test/"]) {
  const page = await browser.newPage({ viewport: { width: 40, height: 20 * hrefs.length } });
  await page.route("**/*", (route) => route.fulfill({ contentType: "text/html", body: "<!doctype html><body style='margin: 0'></body>" }));
  await page.goto(address);
  await page.evaluate((hrefs) => {
    for (const href of hrefs) {
      const a = document.body.appendChild(document.createElement("a"));
      a.setAttribute("href", href);
      a.style.display = "block";
      a.appendChild(document.createElement("div")).style.cssText = "width: 40px; height: 20px; background: currentcolor";
    }
  }, hrefs);
  await page.waitForTimeout(500);
  const { data, width } = decode(await page.screenshot());
  hrefs.forEach((href, i) => {
    const color = [...data.subarray((20 * i + 10) * width * 4 + 80, (20 * i + 10) * width * 4 + 83)].join();
    console.log([address, JSON.stringify(href), { "0,0,238": "link", "85,26,139": "visited" }[color] ?? color].join("\t"));
  });
  await page.close();
}
await browser.close();
