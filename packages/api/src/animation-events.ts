// Listeners for the events of CSS animations, behind a ref. No such event is sent here. So they are taken, and before each picture the renderer is asked
// whether an animation runs in the element or in anything in it, because the events bubble. If one does, that is an error.
// https://drafts.csswg.org/css-animations-1/#events.
import { whileNotAborted } from "./abort.ts";
import { computed, timeFollowsVideo } from "./host.ts";
import { computedOf } from "./sizes.ts";
import { refuse } from "./problem.ts";
import type { HostElement } from "./tree.ts";

const EVENTS = ["animationstart", "animationiteration", "animationend", "animationcancel"];
const FIX = "Remove the listener or the animation. Calculate what it does from useCurrentFrame() and useVideoConfig().";
/** What the renderer is asked for. No property has a space in its name. It answers with names, or with "none". */
const QUESTION = "running animations";

interface Listener {
  node: HostElement;
  type: string;
  run: unknown;
  capture: boolean;
}
let listeners: readonly Listener[] = [];
const listenerOf = (node: HostElement, type: string, run: unknown, options: unknown): Listener => ({
  node,
  type,
  run,
  capture: Boolean(Object(options) === options ? (options as { capture?: unknown }).capture : options),
});
const isSame = (one: Listener, other: Listener) => one.node === other.node && one.type === other.type && one.run === other.run && one.capture === other.capture;

/** False if it is another event, or if nobody can say which animations run. */
export function addAnimationListener(node: HostElement, type: string, run: unknown, options: unknown): boolean {
  if (!EVENTS.includes(type) || computed === null || !timeFollowsVideo) return false;
  if (run === null || run === undefined) return true;
  if (Object(run) !== run) throw new TypeError("addEventListener() needs a function or an object");
  const added = listenerOf(node, type, run, options);
  if (listeners.some((one) => isSame(one, added))) return true;
  whileNotAborted(
    options,
    () => void (listeners = [...listeners, added]),
    () => void (listeners = listeners.filter((one) => one !== added)),
  );
  return true;
}
export function removeAnimationListener(node: HostElement, type: string, run: unknown, options: unknown): void {
  const removed = listenerOf(node, type, run, options);
  listeners = listeners.filter((one) => !isSame(one, removed));
}

/** To be called before each picture. An element that is not in the page has no animations. */
export function checkAnimations(): void {
  for (const { node, type } of listeners) {
    if (!node.isInPage) continue;
    const feature = `${node.tag} ref: addEventListener(${JSON.stringify(type)})`;
    const running = computedOf(node, QUESTION, feature, FIX, "elementAccess", false);
    if (running !== "none") refuse("elementAccess", feature, `the animation ${running} runs in this element, and its events are not sent here`, FIX, node.source);
  }
}
