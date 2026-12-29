// Frame N returns the raw IEEE 754 bits of function N over a fixed input set, little endian.
// Inputs use only integer arithmetic and exact floating-point steps, so every engine builds the same set.
(() => {
  const COUNT = 60000;
  const unary = [
    "sin", "cos", "tan", "asin", "acos", "atan", "sinh", "cosh", "tanh", "asinh", "acosh", "atanh",
    "exp", "expm1", "log", "log1p", "log2", "log10", "cbrt",
  ];
  // The rest of the list is work that QuickJS leaves to the platform's C library because IEEE 754 or the
  // function's definition allows one result only. Arithmetic NaNs have a different sign on x86-64, so use one NaN.
  const exact = (name, fn) => [
    name,
    (x, y) => {
      const result = fn(x, y);
      return result === result ? result : NaN;
    },
  ];
  const byte = new Uint8ClampedArray(1);
  const functions = [
    ...unary.map((name) => [name, Math[name]]),
    ["atan2", Math.atan2],
    ["pow", Math.pow],
    ["**", (x, y) => x ** y],
    ["hypot", Math.hypot],
    ["hypot3", (x, y) => Math.hypot(x, y, 1.5)],
    exact("%", (x, y) => x % y),
    exact("% near 0", (x, y) => ((x % 1024) * 2 ** -1050) % ((y % 1024) * 2 ** -1060)),
    ...["sqrt", "floor", "ceil", "trunc", "round", "fround"].map((name) => exact(name, Math[name])),
    exact("f16round", Math.f16round ?? f16round),
    exact("clamp to byte", (x) => {
      byte[0] = Math.floor(x * 2) / 2; // halves show the rounding rule
      return byte[0];
    }),
    exact("modf", (x) => (pauses(x) ? 1 : 0)),
    exact("pow near 0", (x, y) => (1.9 + Math.abs(x % 1) / 10) ** -(1080 + Math.abs(Math.floor(y) % 20))),
    exact("JSON.parse", (x, y) =>
      Number.isFinite(x) ? JSON.parse(x.toExponential(Math.floor(Math.abs(y)) % 21 || 0)) : 0),
  ];

  /** Atomics.pause accepts whole numbers only. It is the one place where QuickJS calls modf. */
  function pauses(x) {
    if (!Atomics.pause) return Number.isInteger(x);
    try {
      Atomics.pause(x);
      return true;
    } catch {
      return false;
    }
  }

  /** For engines without Math.f16round, such as Node 22. */
  function f16round(x) {
    const size = Math.abs(x);
    if (!(size < 65520)) return size >= 65520 ? Math.sign(x) * Infinity : NaN;
    let step = 2 ** -24;
    while (size >= step * 2048) step *= 2;
    const count = size / step;
    let whole = Math.floor(count);
    if (count - whole > 0.5 || (count - whole === 0.5 && whole % 2 === 1)) whole++;
    return (x < 0 || Object.is(x, -0) ? -1 : 1) * whole * step;
  }

  const special = [
    0, -0, 1, -1, 0.5, -0.5, 2, -2, 3, 10, 100, 1e-300, -1e-300, 5e-324, -5e-324, 2.2250738585072014e-308,
    1.7976931348623157e308, -1.7976931348623157e308, 709.782712893384, 709.7827128933841, -745.1332191019411,
    -745.1332191019412, 1.5707963267948966, 3.141592653589793, 6.283185307179586, 0.7853981633974483,
    1.0000000000000002, 0.9999999999999999, 1e22, 9007199254740993, 1024, 1023, -1074, Infinity, -Infinity, NaN,
  ];

  let state;
  // xorshift32
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state >>> 0;
  };
  const words = new Uint32Array(2);
  const double = new Float64Array(words.buffer);

  function input(i, salt) {
    if (i < special.length * special.length) {
      return special[salt ? i % special.length : Math.floor(i / special.length)];
    }
    const a = next();
    const b = next();
    switch (i % 6) {
      case 0: // any bit pattern
        words[0] = a;
        words[1] = b;
        return double[0];
      case 1: // -1 to 1
        return a / 2147483648 - 1;
      case 2: // -1024 to 1024, where animation code works
        return a / 2097152 - 1024;
      case 3: // frame number over a small whole number
        return (a % 100000) / (1 + (b % 120));
      case 4: // next to a multiple of pi / 2, the hard case for sin, cos and tan
        return (a % 200000) * 1.5707963267948966;
      default: // positive, exponents -64 to 63
        words[0] = a;
        words[1] = (b & 0xfffff) | ((959 + (b >>> 25)) << 20);
        return double[0];
    }
  }

  globalThis.mathSweep = { names: functions.map(([name]) => name), COUNT, input, reset: () => (state = 0x2545f491) };

  bloodVideo.onFrame((index) => {
    const fn = functions[index][1];
    const out = new Float64Array(COUNT);
    mathSweep.reset();
    for (let i = 0; i < COUNT; i++) {
      const x = input(i, 0);
      out[i] = fn(x, input(i, 1));
    }
    return new Uint8Array(out.buffer);
  });
})();
