import type { SourcePosition } from "./problem.ts";

// Keyed by the props object. React hands it unchanged to components and to the host, and a component never sees its position.
const positions = new WeakMap<object, SourcePosition>();

const isCount = (value: unknown) => Number.isInteger(value) && (value as number) > 0 && (value as number) < 4294967296;

export function rememberSource(props: object, position: SourcePosition | null): void {
  // Anything the SceneOps contract would refuse is left out: a node may have no position.
  if (position === null || position.file === "" || /^\/|\\/.test(position.file) || !isCount(position.line) || !isCount(position.column)) return;
  positions.set(props, shared(position));
}

/** Most elements come from a few places, so equal positions are one object. It is frozen, because a change would reach all of them. */
const known = new Map<string, Map<number, SourcePosition>>();
function shared(position: SourcePosition): SourcePosition {
  let file = known.get(position.file);
  if (!file) known.set(position.file, (file = new Map()));
  const at = position.line * 65536 + position.column;
  const found = file.get(at);
  // Two places can only have the same number if a column is 65536 or more.
  if (found && found.line === position.line && found.column === position.column) return found;
  file.set(at, Object.freeze(position));
  return position;
}

export const sourceOf = (props: object): SourcePosition | null => positions.get(props) ?? null;
