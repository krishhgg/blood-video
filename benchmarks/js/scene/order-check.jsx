// Checks that the tree after a frame depends only on that frame, whatever was rendered before.
// Frame 0 returns 1 byte if it holds and throws the first difference if not.
import { changes } from "./change-buffer.js";
import { createRoot } from "./host-config.js";
import { Scene } from "./scene.jsx";

/** Applies change buffers the way the receiver must: a changed property keeps its place, a new one goes last. */
class Tree {
  nodes = new Map();
  top = 0;

  apply(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    let at = 16;
    const u32 = () => view.getUint32((at += 4) - 4, true);
    const string = () => {
      const end = at + 2 + view.getUint16(at, true);
      at += 2;
      let text = "";
      while (at < end) text += String.fromCharCode(bytes[at++]);
      return text;
    };
    while (at < bytes.length) {
      const code = bytes[at++];
      const id = u32();
      const node = this.nodes.get(id);
      if (code === 1) {
        this.nodes.set(id, { type: string(), text: "", properties: new Map(), children: [] });
      } else if (code === 2) {
        const child = u32();
        const before = u32();
        const old = node.children.indexOf(child);
        if (old >= 0) node.children.splice(old, 1);
        node.children.splice(before ? node.children.indexOf(before) : node.children.length, 0, child);
      } else if (code === 3) {
        node.children.splice(node.children.indexOf(u32()), 1);
      } else if (code === 4) {
        this.top = id;
      } else if (code === 5) {
        node.text = string();
      } else if (code === 6) {
        const key = string();
        node.properties.set(key, view.getFloat64((at += 8) - 8, true));
      } else if (code === 7) {
        const key = string();
        node.properties.set(key, string());
      } else if (code === 8) {
        node.properties.delete(string());
      } else {
        throw new Error(`unknown operation ${code}`);
      }
    }
  }

  /** The tree as text. Ids are left out: they depend on history and mean nothing. */
  show(id = this.top) {
    const { type, text, properties, children } = this.nodes.get(id);
    return JSON.stringify([type, text, [...properties], children.map((child) => this.show(child))]);
  }
}

/** Styles whose entries change, appear, disappear and change order, and children that move. */
function Mixed({ frame }) {
  const backgroundLast = { backgroundColor: "navy", background: `rgb(${frame}, 0, 0)` };
  const backgroundFirst = { background: `rgb(${frame}, 0, 0)`, backgroundColor: "navy" };
  return (
    <view style={{ background: `rgb(0, ${frame}, 0)`, backgroundColor: "teal" }}>
      <view style={frame % 2 ? backgroundLast : backgroundFirst} />
      <view style={frame % 3 ? { left: 1, ...(frame % 5 ? { top: frame } : {}), width: 9 } : undefined} />
      {[0, 1, 2, 3].filter((i) => (frame + i) % 4).sort((a, b) => ((a + frame) % 3) - ((b + frame) % 3)).map((i) => (
        <text key={i}>{`${i} at ${frame}`}</text>
      ))}
    </view>
  );
}

const FRAMES = 60;

/** The tree after each frame, rendered by one root in the given order. */
function trees(Component, order) {
  const root = createRoot();
  const tree = new Tree();
  const seen = [];
  for (const frame of order) {
    changes.start();
    root.render(<Component frame={frame} />);
    tree.apply(changes.finish(frame));
    seen[frame] = tree.show();
  }
  return seen;
}

bloodVideo.onFrame(() => {
  const forward = Array.from({ length: FRAMES }, (_, i) => i);
  const shuffled = forward.map((i) => (i * 37 + 11) % FRAMES);
  for (const Component of [Mixed, Scene]) {
    const expected = trees(Component, forward);
    for (const order of [shuffled, [...forward].reverse()]) {
      trees(Component, order).forEach((tree, frame) => {
        if (tree !== expected[frame]) {
          throw new Error(`${Component.name} frame ${frame} depends on history:\n${expected[frame]}\n${tree}`);
        }
      });
    }
    const fresh = trees(Component, [31])[31];
    if (fresh !== expected[31]) throw new Error(`${Component.name} frame 31 differs in a new root`);
  }
  return new Uint8Array([1]);
});
