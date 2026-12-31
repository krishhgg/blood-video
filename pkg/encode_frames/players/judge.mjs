// What counts as right. These limits were written down before the first player was tried.
export const LIMITS = { square: 12, mean: 6, duration: 0.05, start: 0.01, level: 0.1, samples: 0 };

/**
 * The number of the picture whose squares are closest to these, near `number`, because the squares come again after
 * 32 pictures. The mean error of the whole picture tells those apart. Also how far the worst square is from `number`.
 */
export function closest(squares, colours, number) {
  const distance = (wanted) => squares.reduce((sum, s, i) => sum + s.reduce((t, v, k) => t + Math.abs(v - wanted[i][k]), 0), 0);
  const all = colours.map((wanted, i) => (Math.abs(i - number) < 16 ? distance(wanted) : Infinity));
  const worst = Math.max(...squares.flatMap((s, i) => s.map((v, k) => Math.abs(v - colours[number][i][k]))));
  return { found: all.indexOf(Math.min(...all)), worst };
}

/** The problems with a picture that should be `number`. */
export function pictureProblems(picture, colours) {
  const { found, worst } = closest(picture.squares, colours, picture.number);
  const problems = [];
  if (found !== picture.number) problems.push(`picture ${picture.number} shows picture ${found}`);
  if (worst > LIMITS.square) problems.push(`picture ${picture.number}: a square is off by ${worst.toFixed(1)}`);
  if (picture.meanError > LIMITS.mean) problems.push(`picture ${picture.number}: the mean error is ${picture.meanError.toFixed(2)}`);
  return { worst, problems };
}

/** The problems with decoded sound: a tone from 2 seconds on, 0.5 at the left and 0.25 at the right. */
export function soundProblems({ rate, samples, channels, start, rms }) {
  const problems = [];
  if (channels !== 2) return [`${channels} channels`];
  if (Math.abs(samples - rate * 5) > LIMITS.samples) problems.push(`${samples} samples at ${rate}, not ${rate * 5}`);
  if (start === null || Math.abs(start - 2) > LIMITS.start) problems.push(`the tone starts at ${start?.toFixed(4)} s`);
  for (const [i, wanted] of [0.5, 0.25].entries()) {
    const level = rms[i] * Math.SQRT2;
    if (Math.abs(level / wanted - 1) > LIMITS.level) problems.push(`channel ${i} is as loud as ${level.toFixed(3)}, not ${wanted}`);
  }
  return problems;
}

/** The problems with what the page measured. */
export function browserProblems(m, colours, hasSound) {
  const problems = m.error ? [m.error] : [];
  if (m.duration !== undefined && !(Math.abs(m.duration - 5) <= LIMITS.duration)) problems.push(`it lasts ${m.duration} s`);
  if (m.width !== undefined && (m.width !== 640 || m.height !== 360)) problems.push(`it is ${m.width}x${m.height}`);
  for (const picture of m.pictures ?? []) problems.push(...pictureProblems(picture, colours).problems);
  if (!m.error && (m.pictures?.length !== 3 || !(Math.abs(m.played.until - 5) <= LIMITS.duration))) problems.push("it did not play to the end");
  if (hasSound) problems.push(...(m.sound ? soundProblems(m.sound) : [m.soundError ?? "no sound"]));
  return problems;
}
