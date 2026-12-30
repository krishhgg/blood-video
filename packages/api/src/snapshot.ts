// What a tree of React shows and remembers, as a flat list. Two lists are the same if nothing has changed in between.
// It copies, because a project may write into an object that stays the same one.
import type { Fiber } from "./motion.ts";
import { isPagePart } from "./environment.ts";

/** Tags of React's nodes. react-reconciler is pinned to one version. */
const CLASS = 1;
const ELEMENT = 5;
const TEXT = 6;
const WITH_HOOKS = [0, 11, 15];
interface Hook {
  memoizedState: unknown;
  /** Null for refs, memos and effects. */
  queue: unknown;
  next: Hook | null;
}

/** So that a large state does not take minutes. */
const MOST = 1_000_000;
const FUNCTION = Symbol("function");
const INSTANCE = Symbol("instance");
const LOOP = Symbol("loop");
const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;
const isEffect = (value: unknown): boolean => isObject(value) && "create" in value && "inst" in value;

/** Null if there is too much to compare. */
export function snapshot(top: Fiber): unknown[] | null {
  const out: unknown[] = [];
  const inside: object[] = [];
  /** Asked before anything is copied. */
  const hasRoom = (more: number) => !(isTooLarge ||= out.length + more > MOST);
  let isTooLarge = false;

  function add(value: unknown, sameInstance: boolean): void {
    if (!hasRoom(1)) return;
    if (typeof value === "function") return void out.push(FUNCTION); // A component makes new ones each time it runs.
    if (!isObject(value)) return void out.push(value);
    if (inside.includes(value)) return void out.push(LOOP, inside.length - inside.indexOf(value));
    inside.push(value);
    addObject(value, sameInstance);
    inside.pop();
  }
  function addObject(value: object, sameInstance: boolean): void {
    const all = (kind: string, size: number, items: () => Iterable<unknown>) => {
      if (!hasRoom(size)) return;
      out.push(kind, size);
      for (const item of items()) add(item, sameInstance);
    };
    if (isPagePart(value)) return void out.push(value);
    if (value instanceof Date) return void out.push("date", Date.prototype.getTime.call(value));
    if (value instanceof Map) return all("map", value.size * 2, () => [...Map.prototype.entries.call(value)].flat());
    if (value instanceof Set) return all("set", value.size, () => Set.prototype.values.call(value));
    if (ArrayBuffer.isView(value) && !(value instanceof DataView)) return all("numbers", (value as Uint8Array).length, () => value as Uint8Array);
    const prototype: unknown = Object.getPrototypeOf(value);
    // What is in an instance of a class is its own business. Reading it could run code of the project.
    if (!Array.isArray(value) && prototype !== null && prototype !== Object.prototype) return void out.push(sameInstance ? value : INSTANCE);
    if (Array.isArray(value) && !hasRoom(value.length)) return;
    const found = Object.getOwnPropertyDescriptors(value) as Record<string, PropertyDescriptor>;
    const names = Object.keys(found);
    out.push(Array.isArray(value) ? "array" : "object", names.length);
    for (const name of names) {
      out.push(name);
      add("value" in found[name]! ? found[name].value : FUNCTION, sameInstance);
    }
  }
  function visit(fiber: Fiber): void {
    out.push(fiber.tag, fiber.key);
    if (fiber.tag === TEXT) add(fiber.memoizedProps, true);
    else if (fiber.tag === ELEMENT) {
      const { children, ...props } = fiber.memoizedProps;
      add(props, false);
      if (!isObject(children)) add(children, false); // Others have nodes of their own.
    } else if (fiber.tag === CLASS) add(fiber.memoizedState, true);
    else if (WITH_HOOKS.includes(fiber.tag)) {
      for (let hook = fiber.memoizedState as Hook | null; hook !== null; hook = hook.next) {
        const { memoizedState: value, queue } = hook;
        // A memo is an array. It may make a new instance from the same values, so there any instance will do.
        if (queue !== null || !isEffect(value)) add(value, queue !== null || !Array.isArray(value));
      }
    }
    for (let child = fiber.child; child !== null; child = child.sibling) visit(child);
  }
  visit(top);
  return isTooLarge ? null : out;
}

/** `isAlike` is asked about two values that differ. */
export const isSameSnapshot = (one: readonly unknown[] | null, other: readonly unknown[] | null, isAlike: (before: unknown, now: unknown) => boolean = () => false): boolean =>
  one !== null && other !== null && one.length === other.length && one.every((value, index) => Object.is(value, other[index]) || isAlike(value, other[index]));
