import { createContext, type ReactNode } from "react";
import createReconciler from "react-reconciler";
import { type Source, sourceOf } from "./sources.ts";

export interface HostNode {
  type: string;
  props: Record<string, unknown>;
  source: Source | null;
  children: (HostNode | string)[];
}
interface Text {
  text: string;
}
type Child = (Omit<HostNode, "children"> & { children: Child[] }) | Text;
type Parent = { children: Child[] };

const append = (parent: Parent, child: Child) => void parent.children.push(child);
const nothing = () => {};
let priority = 0;

const reconciler = createReconciler({
  supportsMutation: true,
  supportsPersistence: false,
  supportsHydration: false,
  isPrimaryRenderer: true,
  createInstance: (type: string, { children: _, ...props }: Record<string, unknown>, ...rest: unknown[]): Child => {
    const fiber = rest[2] as { pendingProps: object };
    return { type, props, source: sourceOf(fiber.pendingProps), children: [] };
  },
  createTextInstance: (text: string): Child => ({ text }),
  appendInitialChild: append,
  appendChildToContainer: append,
  appendChild: append,
  finalizeInitialChildren: () => false,
  shouldSetTextContent: () => false,
  getRootHostContext: () => null,
  getChildHostContext: (context: null) => context,
  getPublicInstance: (instance: unknown) => instance,
  prepareForCommit: () => null,
  resetAfterCommit: nothing,
  preparePortalMount: nothing,
  clearContainer: (container: Parent) => void (container.children = []),
  scheduleTimeout: nothing,
  cancelTimeout: nothing,
  noTimeout: -1,
  getInstanceFromNode: () => null,
  beforeActiveInstanceBlur: nothing,
  afterActiveInstanceBlur: nothing,
  prepareScopeUpdate: nothing,
  getInstanceFromScope: () => null,
  detachDeletedInstance: nothing,
  setCurrentUpdatePriority: (next: number) => void (priority = next),
  getCurrentUpdatePriority: () => priority,
  resolveUpdatePriority: () => priority || 32,
  trackSchedulerEvent: nothing,
  resolveEventType: () => null,
  resolveEventTimeStamp: () => -1.1,
  shouldAttemptEagerTransition: () => false,
  requestPostPaintCallback: nothing,
  maySuspendCommit: () => false,
  NotPendingTransition: null,
  HostTransitionContext: createContext(null),
  resetFormInstance: nothing,
} as unknown as Parameters<typeof createReconciler>[0]);

export function renderToTree(element: ReactNode): (HostNode | string)[] {
  const container: Parent = { children: [] };
  const failures: unknown[] = [];
  const fail = (error: unknown) => void failures.push(error);
  const root = reconciler.createContainer(container, 0, null, false, null, "", fail, fail, fail, nothing, null);
  const { updateContainerSync, flushSyncWork } = reconciler as unknown as {
    updateContainerSync(element: ReactNode, root: unknown, parent: null, done: null): void;
    flushSyncWork(): void;
  };
  updateContainerSync(element, root, null, null);
  flushSyncWork();
  if (failures.length > 0) throw failures[0];
  const plain = (child: Child): HostNode | string => ("text" in child ? child.text : { ...child, children: child.children.map(plain) });
  return container.children.map(plain);
}
