// What the bundler puts in place of window.size and so on.
// A class, because the project's tsconfig could change what its fields do.
class Size {
  value = 0;
}
const size = new Size();
export const pageWindow = {
  get size() {
    return size.value;
  },
  add: () => ++size.value,
  fail() {
    throw new Error("from the window");
  },
};
