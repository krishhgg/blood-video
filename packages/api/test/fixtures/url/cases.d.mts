/** An address, what it is relative to, and a part that is written afterwards. */
export type Case = [address: string, base: string | null, part?: string, value?: string];
export const CASES: Case[];
export const PROGRAMS: [code: string, answer: unknown][];
export function mixed(seed: number): Generator<Case>;
export function answerTo(one: Case, URL: unknown): string;
export function names(seed: number): Generator<Case>;
