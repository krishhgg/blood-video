export type Rendered = [tag: string, props: Record<string, unknown> | null, ...children: unknown[]];
export const CHILDREN: { name: string; steps: (Rendered | { write: string })[]; own: number[]; below: number[] }[];
