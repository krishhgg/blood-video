import type { FunctionComponent } from "react";
export const RESIZE: Record<string, { scene: FunctionComponent<{ frame: number; say: (text: string) => void }>; expected: string[][] }>;
