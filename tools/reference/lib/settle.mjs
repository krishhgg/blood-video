/**
 * Loads every font and image, and then paints the page from scratch.
 *
 * The fresh paint matters. The browser leaves out a background that an opaque image covers, but only if
 * the image had arrived when the box was painted. Otherwise the background shows as a fringe around
 * rounded corners. Without this step, two runs on one machine gave two different pictures.
 */
export const settle = (page) =>
  page.evaluate(async () => {
    await Promise.all([...document.fonts].map((face) => face.load()));
    await Promise.all([...document.images].map((image) => image.decode())); // Rejects a broken picture.
    const nextFrame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    const root = document.getElementById("root");
    root.style.display = "none";
    await nextFrame();
    root.style.removeProperty("display");
    await nextFrame();
    const { width, height } = root.getBoundingClientRect();
    return { width, height };
  });
