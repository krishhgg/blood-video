// Interpolation and spring functions written for this benchmark.

/** Maps x through ascending `input` points to `output`, holding the end values outside. */
export function interpolate(x, input, output, ease = (t) => t) {
  const last = input.length - 1;
  if (x <= input[0]) return output[0];
  if (x >= input[last]) return output[last];
  let i = 1;
  while (x > input[i]) i++;
  const t = ease((x - input[i - 1]) / (input[i] - input[i - 1]));
  return output[i - 1] + (output[i] - output[i - 1]) * t;
}

export const easeInOut = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Position at time `seconds` of an underdamped spring released at 0 with target 1. */
export function spring(seconds, { stiffness = 120, damping = 12, mass = 1 } = {}) {
  if (seconds <= 0) return 0;
  const natural = Math.sqrt(stiffness / mass);
  const ratio = damping / (2 * Math.sqrt(stiffness * mass));
  const damped = natural * Math.sqrt(1 - ratio * ratio);
  const decay = Math.exp(-ratio * natural * seconds);
  const phase = damped * seconds;
  return 1 - decay * (Math.cos(phase) + ((ratio * natural) / damped) * Math.sin(phase));
}

/** Blends two [r, g, b] colours. */
export function mix(from, to, t) {
  const channel = (i) => Math.round(from[i] + (to[i] - from[i]) * t);
  return `rgb(${channel(0)}, ${channel(1)}, ${channel(2)})`;
}
