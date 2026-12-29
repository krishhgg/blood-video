import { useEffect, useState } from "react";
import { cancelRender, continueRender, delayRender } from "remotion";

const PREFIX = "OBSERVED ";
export const emit = (value: unknown) => console.log(PREFIX + JSON.stringify(value));

/** JSON has no NaN, infinities or negative zero, so these are written as strings. */
export const plain = (value: unknown): unknown => {
  if (typeof value === "number" && (!Number.isFinite(value) || Object.is(value, -0))) return Object.is(value, -0) ? "-0" : String(value);
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  return value;
};

/** Runs `report` after the page has been built, and holds the frame until it is done. */
export const useReport = (report: () => void) => {
  const [handle] = useState(() => delayRender("Reporting observed values"));
  useEffect(() => {
    try {
      report();
      continueRender(handle);
    } catch (error) {
      cancelRender(error);
    }
  });
};
