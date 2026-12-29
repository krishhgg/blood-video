// Three more draws. Each was recorded after the misses of the one before had been fixed. See the README.
import { draw } from "./heldout.ts";

export const confirm = draw(20270131, { easing: 30, interpolate: 130, spring: 130, measure: 20, trees: 60 }, 0.4, 0.08);
export const confirm2 = draw(20270201, { easing: 10, interpolate: 20, spring: 20, measure: 5, trees: 120 }, 0.3, 0.3);
export const confirm3 = draw(20270202, { easing: 5, interpolate: 10, spring: 10, measure: 5, trees: 150 }, 0.5, 0.15);
