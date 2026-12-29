import type { SourcePosition } from "./problem.ts";

// The position belongs to the props object. React hands it unchanged to components and to the host.
//
// It is in a private field, which can be added to any object by a constructor that returns that object. Nobody else can see it: not
// Object.keys(), Reflect.ownKeys(), a spread or JSON. An entry in a WeakMap would take several times the memory.
class Given {
  constructor(object: object) {
    return object;
  }
}
class Positioned extends Given {
  #position: SourcePosition;
  constructor(props: object, position: SourcePosition) {
    super(props);
    this.#position = position;
  }
  /** Whether there was a position to replace. This also works after Object.freeze(). */
  static replace(props: object, position: SourcePosition): boolean {
    if (!(#position in props)) return false;
    props.#position = position;
    return true;
  }
  static get(props: object): SourcePosition | null {
    return #position in props ? props.#position : null;
  }
}
/** For props that take no more fields, for example frozen ones. Whatever is in here never gets the field later. */
const positions = new WeakMap<object, SourcePosition>();
/** Each try that fails makes an error, which takes time. After this many, all props without the field go to the WeakMap. */
const MOST_FAILURES = 100;
let failures = 0;

const isCount = (value: unknown) => Number.isInteger(value) && (value as number) > 0 && (value as number) < 4294967296;

export function rememberSource(props: object, position: SourcePosition | null): void {
  // Anything the SceneOps contract would refuse is left out: a node may have no position.
  if (position === null || position.file === "" || /^\/|\\/.test(position.file) || !isCount(position.line) || !isCount(position.column)) return;
  const one = shared(position);
  if (Positioned.replace(props, one)) return;
  if (failures < MOST_FAILURES) {
    // Object.isExtensible() would tell, but it runs code of the project if the props are a Proxy.
    try {
      new Positioned(props, one);
      return;
    } catch {
      failures++;
    }
  }
  positions.set(props, one);
}

/** A library may make up positions in every frame. After this many, new ones are no longer shared, which only costs memory. */
const MOST_POSITIONS = 10_000;
let count = 0;
/** Most elements come from a few places, so equal positions are one object. It is frozen, because a change would reach all of them. */
const known = new Map<string, Map<number, SourcePosition>>();
function shared(position: SourcePosition): SourcePosition {
  const file = known.get(position.file);
  const at = position.line * 65536 + position.column;
  const found = file?.get(at);
  // Two places can only have the same number if a column is 65536 or more.
  if (found && found.line === position.line && found.column === position.column) return found;
  Object.freeze(position);
  if (count < MOST_POSITIONS) {
    count++;
    if (file) file.set(at, position);
    else known.set(position.file, new Map([[at, position]]));
  }
  return position;
}

export const sourceOf = (props: object): SourcePosition | null => Positioned.get(props) ?? positions.get(props) ?? null;
