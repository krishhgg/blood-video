// Private test format, little endian. The real format comes from docs/contracts/.
//
// Header: u32 magic "BVT0", u32 frame, u32 operation count, u32 total bytes.
//   1 create  u32 node, string type        5 text    u32 node, string
//   2 insert  u32 parent, child, before    6 number  u32 node, string key, f64
//   3 remove  u32 parent, child            7 string  u32 node, string key, string
//   4 root    u32 node (0 = none)          8 unset   u32 node, string key
// string: u16 byte length, then UTF-8.

const MAGIC = 0x30545642;
let bytes = new Uint8Array(1 << 18);
let view = new DataView(bytes.buffer);
let at = 0;
let operations = 0;

function reserve(extra) {
  if (at + extra <= bytes.length) return;
  const bigger = new Uint8Array(Math.max(bytes.length * 2, at + extra));
  bigger.set(bytes.subarray(0, at));
  bytes = bigger;
  view = new DataView(bytes.buffer);
}

function u32(value) {
  view.setUint32(at, value, true);
  at += 4;
}

function string(value) {
  const length = value.length;
  reserve(2 + length * 3);
  const start = at;
  at += 2;
  for (let i = 0; i < length; i++) {
    let c = value.charCodeAt(i);
    if (c < 0x80) {
      bytes[at++] = c;
      continue;
    }
    c = value.codePointAt(i);
    if (c < 0x800) {
      bytes[at++] = 0xc0 | (c >> 6);
    } else {
      if (c > 0xffff) {
        i++;
        bytes[at++] = 0xf0 | (c >> 18);
        bytes[at++] = 0x80 | ((c >> 12) & 63);
      } else {
        bytes[at++] = 0xe0 | (c >> 12);
      }
      bytes[at++] = 0x80 | ((c >> 6) & 63);
    }
    bytes[at++] = 0x80 | (c & 63);
  }
  const size = at - start - 2;
  if (size > 0xffff) throw new RangeError(`string of ${size} bytes is too long for the test buffer`);
  view.setUint16(start, size, true);
}

function begin(code, ...ids) {
  reserve(1 + 4 * ids.length);
  operations++;
  bytes[at++] = code;
  for (const id of ids) u32(id);
}

export const changes = {
  start() {
    at = 16;
    operations = 0;
  },
  finish(frame) {
    view.setUint32(0, MAGIC, true);
    view.setUint32(4, frame, true);
    view.setUint32(8, operations, true);
    view.setUint32(12, at, true);
    return bytes.subarray(0, at);
  },
  create(node, type) {
    begin(1, node);
    string(type);
  },
  insert(parent, child, before) {
    begin(2, parent, child, before);
  },
  remove(parent, child) {
    begin(3, parent, child);
  },
  root(node) {
    begin(4, node);
  },
  text(node, value) {
    begin(5, node);
    string(value);
  },
  property(node, key, value) {
    if (value === undefined || value === null) {
      begin(8, node);
      string(key);
    } else if (typeof value === "number") {
      begin(6, node);
      string(key);
      reserve(8);
      view.setFloat64(at, value, true);
      at += 8;
    } else {
      begin(7, node);
      string(key);
      string(String(value));
    }
  },
};
