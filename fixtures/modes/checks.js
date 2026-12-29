(function () {
  const results = {};
  const check = (name, run) => {
    try {
      results[name] = String(run());
    } catch (error) {
      results[name] = error.name;
    }
  };
  check("undeclared name", () => {
    leaked = 1;
    return delete globalThis.leaked ? "global" : "kept";
  });
  check("frozen object", () => ((Object.freeze({ a: 1 }).a = 2), "ignored"));
  check("property with only a getter", () => (({ get a() { return 1; } }).a = 2, "ignored"));
  check("property of a text", () => (("x".a = 1), "ignored"));
  check("this in a plain call", () => (function () { return typeof this; })());
  check("arguments.callee", () => (function () { return typeof arguments.callee; })());
  check("arguments and parameters", () => (function (a) { arguments[0] = 2; return a === 2 ? "linked" : "separate"; })(1));
  check("delete a fixed property", () => delete Object.freeze({ a: 1 }).a);
  check("function in a block", () => (function () { { function inner() {} } return typeof inner; })());
  return results;
})
