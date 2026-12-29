// A module of the project that is not strict. The bundler puts such files into a part of their own, before all others.
/** Whether code that runs while the project loads can reach the bundler's table. If so, it gives every line to a package. */
exports.saw = [];
exports.reach = (from) => {
  const table = globalThis.__bloodVideoLines;
  exports.saw.push(`${from}: ${table !== undefined}`);
  table?.unshift([1, 1e9, "mine"]);
};
exports.reach("loose script");
void Promise.resolve().then(() => exports.reach("loose job"));
setTimeout(() => exports.reach("loose timer"), 0);
