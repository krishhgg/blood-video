// MutationObserver for the attributes and the children of one element. A change of a child is an error, because its record is not built yet.
// The attributes of the page itself never change. An element behind a ref changes when React or the
// project writes to it, if the time follows the video. https://dom.spec.whatwg.org/#mutation-observers.
// What Chrome says is in test/observed-mutations.json.
import { refuse } from "./problem.ts";
import type { HostElement } from "./tree.ts";

/** element.ts sets it. It needs environment.ts, which needs this file, so it cannot be imported here. */
let elementOf: (value: unknown) => HostElement | null = () => null;
export const findElementsWith = (given: typeof elementOf): void => void (elementOf = given);

const NAME = "MutationObserver.observe()";
const FIX = "Remove the observer. Calculate what it does from useCurrentFrame().";
const stop = (why: string, feature = NAME) => refuse("browserGlobal", feature, why, FIX);

/** https://dom.spec.whatwg.org/#interface-mutationrecord */
class AttributeRecord {
  readonly #target: object;
  readonly #name: string;
  constructor(target: object, name: string) {
    this.#target = target;
    this.#name = name;
  }
  get type() { return "attributes"; }
  get target() { return this.#target; }
  get attributeName() { return this.#name; }
  get attributeNamespace() { return null; }
  /** Only an observer with attributeOldValue gets one. */
  get oldValue() { return null; }
  get previousSibling() { return null; }
  get nextSibling() { return null; }
  get addedNodes(): never { return stop("only attributes are watched here", "MutationRecord.addedNodes"); }
  get removedNodes(): never { return stop("only attributes are watched here", "MutationRecord.removedNodes"); }
}

interface Watch {
  target: object;
  /** Null for all attributes. */
  names: ReadonlySet<string> | null;
  hear: (name: string) => void;
  children: "none" | "own" | "all";
  hearOfChildren: (isBelow: boolean) => void;
}
type Tell = (target: object, name: string) => void;

/** `html` is document.documentElement. Remotion never changes its attributes (recorded), and a project cannot change them here. */
export function observerFor(html: object): new (changed: unknown) => object {
  let made = 0;
  /** Those with something to tell, each with its number. */
  let pending = new Map<number, () => void>();
  /** https://dom.spec.whatwg.org/#queue-a-mutation-observer-compound-microtask */
  const plan = (order: number, run: () => void) => {
    if (pending.size === 0) {
      void Promise.resolve().then(() => {
        // Chrome tells the one that was made first. By the standard, it is the one that heard something first.
        const all = [...pending].sort(([a], [b]) => a - b);
        pending = new Map();
        for (const [, one] of all) one();
      });
    }
    pending.set(order, run);
  };

  class MutationObserver {
    readonly #run: (records: object[], observer: object) => unknown;
    readonly #order = made++;
    readonly #watched = new Map<HostElement, Watch>();
    #records: object[] = [];
    readonly #tell: Tell = (target, name) => {
      this.#records.push(Object.freeze(new AttributeRecord(target, name)));
      plan(this.#order, this.#notify);
    };
    readonly #notify = (): void => {
      const records = this.takeRecords();
      if (records.length === 0) return;
      try {
        Reflect.apply(this.#run, this, [records, this]);
      } catch (error) {
        // As for every callback: it is reported, and the others go on.
        (globalThis as unknown as { reportError: (error: unknown) => void }).reportError(error);
      }
    };
    constructor(changed: unknown) {
      if (typeof changed !== "function") throw new TypeError("MutationObserver needs a function");
      this.#run = changed as (records: object[], observer: object) => unknown;
    }
    observe(target: unknown, options: unknown): void {
      // https://dom.spec.whatwg.org/#dom-mutationobserver-observe, steps 1 to 6.
      // Only the options that the page names there are read, each one once. An option may be inherited, and `undefined` is the same as none.
      const given = Object(options) as Record<string, unknown>;
      const { attributeFilter, attributeOldValue, attributes = attributeOldValue !== undefined || attributeFilter !== undefined } = given;
      const { characterDataOldValue, characterData = characterDataOldValue !== undefined, childList, subtree } = given;
      if (!childList && !attributes && !characterData) throw new TypeError(`${NAME} needs at least one of childList, attributes and characterData`);
      if (!attributes && (attributeOldValue || attributeFilter !== undefined)) throw new TypeError(`${NAME} has options for attributes, but attributes is false`);
      if (!characterData && characterDataOldValue) throw new TypeError(`${NAME} has characterDataOldValue, but characterData is false`);
      const node = elementOf(target);
      if (node === null && target !== html) stop("only document.documentElement and the element of a ref can be watched");
      if (characterData) stop("a change of a text cannot be watched");
      if (subtree && attributes) stop("only the attributes of the element itself can be watched, and not those of the elements in it");
      if (node === null) return childList ? stop("of document.documentElement, only the attributes can be watched, and not the children") : undefined;
      if (attributeOldValue) stop("the value from before is not known here");
      // Step 7: an element that is watched already gets the new options, and keeps its place.
      const known = this.#watched.get(node);
      const names = !attributes ? new Set<string>() : attributeFilter === undefined ? null : new Set(Array.from(attributeFilter as Iterable<unknown>, String));
      const children = !childList ? "none" : subtree ? "all" : "own";
      if (known !== undefined) Object.assign(known, { names, children });
      else {
        const watch: Watch = { target: target as object, names, children, hearOfChildren: (isBelow) => {
          if (watch.children === "all" || (watch.children === "own" && !isBelow)) stop("a child was added, moved or taken away, and the function cannot be told of that yet");
        }, hear: (name) => {
          if (watch.names?.size === 0) return;
          // React writes xlink:href with a namespace, and then its name here is only "href".
          if (name.includes(":")) stop(`it is not known here how a browser names the attribute "${name}"`);
          if (watch.names === null || watch.names.has(name)) this.#tell(watch.target, name);
        } };
        this.#watched.set(node, watch);
        node.watchers = [...node.watchers, watch.hear];
        node.childWatchers = [...node.childWatchers, watch.hearOfChildren];
      }
    }
    disconnect(): void {
      for (const [node, { hear, hearOfChildren }] of this.#watched) {
        node.watchers = node.watchers.filter((one) => one !== hear);
        node.childWatchers = node.childWatchers.filter((one) => one !== hearOfChildren);
      }
      this.#watched.clear();
      this.#records = [];
    }
    takeRecords(): object[] {
      const records = this.#records;
      this.#records = [];
      return records;
    }
  }
  Object.freeze(MutationObserver.prototype);
  return Object.freeze(MutationObserver);
}
