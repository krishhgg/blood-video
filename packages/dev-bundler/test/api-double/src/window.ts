// What the bundler puts in place of window.size and so on.
let size = 0;
export const pageWindow = {
  get size() {
    return size;
  },
  add: () => ++size,
  fail() {
    throw new Error("from the window");
  },
};
