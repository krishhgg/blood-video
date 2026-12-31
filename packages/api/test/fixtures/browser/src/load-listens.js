window.addEventListener("keydown", () => {});
const { target, name, capture } = globalThis.listensTo ?? { target: "window", name: "pageshow" };
if (target === "window") window.addEventListener(name, () => {}, capture);
else ({ document, html: document.documentElement })[target].addEventListener(name, () => {}, capture);
