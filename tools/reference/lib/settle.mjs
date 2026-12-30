/**
 * Hides everything on the pages that this tab opens from now on, until settle(). So nothing is drawn before its turn.
 * Call it before the page is loaded.
 */
export const hideUntilSettled = (page) =>
  page.addInitScript(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("* { visibility: hidden !important }");
    document.adoptedStyleSheets = [sheet];
  });

/**
 * Loads every font and image, gives the window the size of #root, draws each picture once on its own, and then paints the
 * page from scratch. Returns the size.
 *
 * Both steps matter. Without them, two runs on one machine gave two different pictures.
 *
 * - One picture after the other: the browser keeps the small copies that it makes of a picture, and was seen to give another
 *   result for a small picture when a different size of the same one was drawn first. It draws on several threads, so on a
 *   page with many sizes the first one changed from run to run. A new paint alone does not help, because the copies stay.
 * - The fresh paint: the browser leaves out a background that an opaque image covers, but only if the image had arrived when
 *   the box was painted. Otherwise the background shows as a fringe around rounded corners.
 */
export async function settle(page) {
  const { size, pictures } = await page.evaluate(async () => {
    await Promise.all([...document.fonts].map((face) => face.load()));
    await Promise.all([...document.images].map((image) => image.decode())); // Rejects a broken picture.
    const pictures = [...document.querySelectorAll("*")].filter((el) => el.tagName === "IMG" || getComputedStyle(el).backgroundImage.includes("url("));
    window.settling = pictures.map((element) => ({ element, inline: [element.style.getPropertyValue("visibility"), element.style.getPropertyPriority("visibility")] }));
    const { width, height } = document.getElementById("root").getBoundingClientRect();
    return { size: { width, height }, pictures: pictures.length };
  });
  await page.setViewportSize(size);
  for (let i = 0; i < pictures; i++) {
    await page.evaluate((i) => window.settling[i].element.style.setProperty("visibility", "visible", "important"), i);
    await page.screenshot(); // Returns when the picture has been drawn. Waiting for frames does not promise that.
    await page.evaluate((i) => {
      const { element, inline } = window.settling[i];
      element.style.removeProperty("visibility");
      if (inline[0]) element.style.setProperty("visibility", ...inline);
    }, i);
  }
  await page.evaluate(async () => {
    delete window.settling;
    const nextFrame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const root = document.getElementById("root");
    const inline = [root.style.getPropertyValue("display"), root.style.getPropertyPriority("display")];
    root.style.setProperty("display", "none", "important");
    document.adoptedStyleSheets = [];
    await nextFrame();
    root.style.removeProperty("display");
    if (inline[0]) root.style.setProperty("display", ...inline);
    await nextFrame();
  });
  return size;
}
