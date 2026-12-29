import type { SourcePosition } from "./problem.ts";

// Keyed by the props object. React hands it unchanged to components and to the host, and a component never sees its position.
const positions = new WeakMap<object, SourcePosition>();

const isCount = (value: unknown) => Number.isInteger(value) && (value as number) > 0 && (value as number) < 4294967296;

export function rememberSource(props: object, position: SourcePosition | null): void {
  // Anything the SceneOps contract would refuse is left out: a node may have no position.
  if (position === null || position.file === "" || /^\/|\\/.test(position.file) || !isCount(position.line) || !isCount(position.column)) return;
  positions.set(props, position);
}

export const sourceOf = (props: object): SourcePosition | null => positions.get(props) ?? null;
