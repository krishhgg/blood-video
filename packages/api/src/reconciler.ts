import { createContext, type ReactNode } from "react";
import createReconciler from "react-reconciler";
import { DefaultEventPriority } from "react-reconciler/constants.js";
import { elementOfNode } from "./element.ts";
import { cancelReactWork, doReactWork, handOverToProject, planReactWork, startNextFrameFresh, videoTime } from "./environment.ts";
import { LISTENER_FIX, quietListeners } from "./listeners.ts";
import { type Fiber, meetMotion, motionProblems } from "./motion.ts";
import { type Diagnostic, note, refuse, type SourcePosition } from "./problem.ts";
import { removedProblems } from "./react-19.ts";
import { sourceOf } from "./sources.ts";
import { snapshot } from "./snapshot.ts";
import { ID_PREFIX } from "./style.ts";
import { append, type Container, HostElement, type HostNode, HostText, NO_NODES, onlyText, place, type Props, take } from "./tree.ts";

let commits = 0;
/** Grows each time React changes the tree. */
export const commitCount = (): number => commits;
let changing = false;
let isCommitting = false;
/** While React puts a new tree in place of the last one, there is a mix of both. Not before its first change: getSnapshotBeforeUpdate() asks for what was there. */
export const isChanging = (): boolean => changing;

// The parts of React's own tree that we read. React has no function for these questions. react-reconciler is pinned to one version.
interface Root {
  current: Fiber;
}
interface MountContainer extends Container {
  root: Root | null;
  mayWait: boolean;
  hasMotion: boolean;
  /** Whether a component with `layout` is there, or was. */
  hasLayout: boolean;
}
/** Set in a commit in which a <Suspense> hides or shows its children. */
const VISIBILITY = 8192;
const SUSPENSE = 13;
/** A <Suspense> has a state only while it shows its fallback. */
function hasFallback(fiber: Fiber): boolean {
  if (fiber.tag === SUSPENSE && fiber.memoizedState !== null) return true;
  for (let child = fiber.child; child !== null; child = child.sibling) if (hasFallback(child)) return true;
  return false;
}

const nothing = () => {};
let priority = 0;

/** What a ref gets if the time does not follow the video. There is no DOM element, so using it is reported instead of giving undefined. */
function publicInstance(node: HostNode): object {
  const tag = node instanceof HostElement ? node.tag : "text";
  const source = node instanceof HostElement ? node.source : null; // Not in the report: one that held the node was freed late in a WebAssembly build of QuickJS.
  const report = (part: string | symbol) =>
    refuse("elementAccess", `${tag} ref: ${String(part)}`, "there is no DOM element behind this ref", "Calculate sizes and positions in the component.", source);
  const listeners = quietListeners((part, why) => refuse("elementAccess", `${tag} ref: ${part}`, why, LISTENER_FIX, source), () => false);
  return new Proxy({}, { get: (_, part) => part === "addEventListener" || part === "removeEventListener" ? listeners[part] : (typeof part === "symbol" || part === "then" || part === "toJSON" ? undefined : report(part)), set: (_, part) => report(part) });
}
const instances = new WeakMap<HostNode, object>();

/** The tag of the element that createPortal() of react-dom gives. No tag that a project writes has a space. */
export const PORTAL = "react-dom createPortal";
const inPackage = ({ file }: SourcePosition) => /(^|\/)node_modules\//.test(file);
/** The place of what is in the portal, or of the nearest element around it, that the project itself has written. */
function placeOfPortal(within: unknown, around: Fiber | null): SourcePosition | null {
  const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;
  const own = (props: unknown) => {
    const found = isObject(props) ? sourceOf(props) : null;
    return found !== null && !inPackage(found) ? found : null;
  };
  let found = isObject(within) && "props" in within ? own(within.props) : null;
  for (let fiber = around; found === null && fiber !== null; fiber = fiber.return) found = own(fiber.memoizedProps);
  return found;
}
function refusePortal({ within, by }: Props, fiber: Fiber): never {
  const who = typeof by === "string" ? `. The npm package "${by}" calls it` : "";
  refuse("reactDom", "react-dom: createPortal", `it puts elements into another part of a page, and there is no page here${who}`, "Return the elements from the component itself. For a dialog, a menu or a tooltip of a package, look for a way to show it without a portal.", placeOfPortal(within, fiber.return));
}

/** For each way in which React changes what is there. */
const changes = <A extends unknown[]>(change: (...given: A) => void) => (...given: A): void => {
  changing = isCommitting;
  change(...given);
};

const reconciler = createReconciler({
  supportsMutation: true,
  supportsPersistence: false,
  supportsHydration: false,
  isPrimaryRenderer: true,
  createInstance(type: string, props: Props, _root: unknown, isInSvg: boolean, fiber: Fiber) {
    if (type === PORTAL) refusePortal(props, fiber);
    if (type === "") refuse("componentProp", "an element without a name", "a tag cannot be empty", "Check the value that is used as the tag.", sourceOf(props));
    // The renderer takes this one for `document.head`.
    if (type === "head") refuse("element", "<head>", "this element is not supported", "Put its style element directly into the component.", sourceOf(props));
    return new HostElement(type, props, isInSvg || type === "svg");
  },
  createTextInstance: (text: string) => new HostText(text),
  appendInitialChild: (parent: Container, child: HostNode) => append(parent, child),
  finalizeInitialChildren: () => false,
  // Text that is an only child belongs to its element, which saves React a whole component for it.
  shouldSetTextContent: (type: string, props: Props) => onlyText(type, props) !== null,
  resetTextContent: changes((node: HostElement) => node.clear()),
  appendChild: changes((parent: Container, child: HostNode) => place(parent, child, null)),
  appendChildToContainer: changes((parent: Container, child: HostNode) => place(parent, child, null)),
  insertBefore: changes(place),
  insertInContainerBefore: changes(place),
  removeChild: changes(take),
  removeChildFromContainer: changes(take),
  clearContainer: changes((container: Container) => void (container.children = NO_NODES)),
  commitUpdate: changes((node: HostElement, _type: string, _old: Props, props: Props) => node.update(props)),
  commitTextUpdate: changes((node: HostText, _old: string, text: string) => void (node.text = text)),
  hideInstance: changes((node: HostElement) => node.setHidden(true)),
  unhideInstance: changes((node: HostElement) => node.setHidden(false)),
  hideTextInstance: changes((node: HostText) => void (node.hidden = true)),
  unhideTextInstance: changes((node: HostText) => void (node.hidden = false)),
  // Whether the children are in SVG. https://html.spec.whatwg.org/multipage/parsing.html#html-integration-point
  getRootHostContext: () => false,
  getChildHostContext: (isInSvg: boolean, type: string) => (type === "svg" ? true : type === "foreignObject" ? false : isInSvg),
  getPublicInstance: (node: HostNode) => {
    if (videoTime !== null && node instanceof HostElement) return elementOfNode(node);
    const known = instances.get(node) ?? publicInstance(node);
    instances.set(node, known);
    return known;
  },
  prepareForCommit(container: MountContainer) {
    // Before any effect runs and before the package measures what leaves, because it may stop there, at something inside it.
    const finished = container.root!.current.alternate;
    if (videoTime !== null && finished !== null) for (const found of motionProblems(finished)) note(found);
    isCommitting = true;
    return null;
  },
  resetAfterCommit(container: MountContainer) {
    commits++;
    changing = false;
    isCommitting = false;
    // The tree that React has just finished. It becomes the current one right after this.
    const finished = container.root!.current.alternate;
    if (finished === null) return;
    if ((finished.subtreeFlags & VISIBILITY) !== 0) container.mayWait = true;
    const { hasMotion, hasLayout } = meetMotion(finished);
    container.hasLayout ||= hasLayout;
    if (hasMotion) {
      container.hasMotion = true;
      startNextFrameFresh();
    }
  },
  preparePortalMount: nothing,
  // React would show a loaded component a little later, to avoid flicker. A frame has to have it at once.
  scheduleTimeout: planReactWork,
  cancelTimeout: cancelReactWork,
  noTimeout: -1,
  getInstanceFromNode: () => null,
  beforeActiveInstanceBlur: nothing,
  afterActiveInstanceBlur: nothing,
  prepareScopeUpdate: nothing,
  getInstanceFromScope: () => null,
  detachDeletedInstance: nothing,
  setCurrentUpdatePriority: (next: number) => void (priority = next),
  getCurrentUpdatePriority: () => priority,
  resolveUpdatePriority: () => priority || DefaultEventPriority,
  trackSchedulerEvent: nothing,
  resolveEventType: () => null,
  resolveEventTimeStamp: () => -1.1,
  shouldAttemptEagerTransition: () => false,
  requestPostPaintCallback: nothing,
  maySuspendCommit: () => false,
  maySuspendCommitOnUpdate: () => false,
  maySuspendCommitInSyncRender: () => false,
  preloadInstance: () => true,
  startSuspendingCommit: () => null,
  suspendInstance: nothing,
  suspendOnActiveViewTransition: nothing,
  waitForCommitToBeReady: () => null,
  getSuspendedCommitReason: () => null,
  NotPendingTransition: null,
  HostTransitionContext: createContext(null),
  resetFormInstance: nothing,
} as unknown as Parameters<typeof createReconciler>[0]);

// createReconciler() has loaded React's scheduler, which keeps the timers and the clock that it found.
handOverToProject();

/** Runs `change` and renders what it changed before it returns. Inside an effect React waits until the effect is over. */
export const flushSync = <R>(change: () => R): R => reconciler.flushSyncFromReconciler(change);

const MOST_ROUNDS = 1000;

/** One React root and the tree it builds. */
export class Mount {
  readonly container: MountContainer = { children: NO_NODES, root: null, mayWait: false, hasMotion: false, hasLayout: false };
  /** An error boundary of the project has caught an error. It keeps showing that, although a later frame may be fine. */
  caught = false;
  readonly #root: ReturnType<typeof reconciler.createContainer>;

  /** `name` is that of the component, if it begins with a capital letter. React says no more about it, and others can have the same one. */
  constructor(onError: (error: unknown, name: string | null) => void) {
    // What to show after an error that the project catches is its own business. Problems of ours have been noted by then.
    const onCaught = () => void (this.caught = true);
    const onUncaught = (error: unknown, { componentStack }: { componentStack?: string | null }) => {
      onError(error, /^\s*at (?:new )?([A-Z]\w*)(?=[\s(]|$)/.exec(componentStack ?? "")?.[1] ?? null);
    };
    this.#root = reconciler.createContainer(this.container as never, 1, null, false, null, ID_PREFIX, onUncaught, onCaught, nothing, nothing, null);
    this.container.root = this.#root as unknown as Root;
  }
  /** True while a <Suspense> shows its fallback. React tells nobody, so this looks for one, but only after something was hidden or shown. */
  isWaiting(): boolean {
    if (this.container.mayWait) this.container.mayWait = hasFallback(this.container.root!.current);
    return this.container.mayWait;
  }
  /** To be asked when the frame is complete. */
  removedProblems(): Diagnostic[] {
    return removedProblems(this.container.root!.current);
  }
  /** To be asked when the frame is complete. */
  motionProblems(): Diagnostic[] {
    return this.container.hasMotion ? motionProblems(this.container.root!.current) : [];
  }
  /** What the tree shows and what its components remember. */
  snapshot(): unknown[] | null {
    return snapshot(this.container.root!.current);
  }
  render(element: ReactNode): void {
    reconciler.updateContainerSync(element, this.#root, null, null);
  }
}

/** Does everything React has planned: renders, effects and what they lead to. Returns false if there is no end to it. */
export function finishReactWork(): boolean {
  for (let round = 0; round < MOST_ROUNDS; round++) {
    reconciler.flushSyncWork();
    const effects = reconciler.flushPassiveEffects();
    if (!doReactWork() && !effects) return true;
  }
  return false;
}
