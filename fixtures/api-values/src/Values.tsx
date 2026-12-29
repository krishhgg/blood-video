import { type Case, groups } from "./cases";
import { emit, plain, useReport } from "./emit";

const observe = ({ run, inputs }: Case) =>
  inputs.map((input) => {
    try {
      return plain(run(input));
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) };
    }
  });

export const Values = () => {
  useReport(() => {
    let count = 0;
    for (const [group, cases] of Object.entries(groups)) {
      for (const item of cases) {
        emit({ group, id: item.id, call: item.call, options: plain(item.options), inputs: plain(item.inputs), outputs: observe(item) });
        count++;
      }
    }
    emit({ total: count });
  });
  return null;
};
