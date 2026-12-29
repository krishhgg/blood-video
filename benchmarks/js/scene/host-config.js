// Minimal react-reconciler host that writes changed properties to the change buffer.
import { createContext } from "react";
import createReconciler from "react-reconciler";
import { DefaultEventPriority, ConcurrentRoot, NoEventPriority } from "react-reconciler/constants.js";
import { changes } from "./change-buffer.js";

let nextId = 1;
let priority = NoEventPriority;
const noop = () => {};
const never = () => false;
const none = () => null;
const isText = (children) => typeof children === "string" || typeof children === "number";

/**
 * Sends the difference between two styles so that the receiver ends with exactly the entries of
 * `after`, in its order. The receiver keeps a changed entry in place and adds a new one last. So
 * from the first place where the names differ, this removes the old entries and sends all the rest.
 */
function writeStyle(id, before, after) {
  const names = Object.keys(after);
  const oldNames = Object.keys(before);
  let same = 0;
  while (same < names.length && names[same] === oldNames[same]) {
    const name = names[same++];
    if (after[name] !== before[name]) changes.property(id, name, after[name]);
  }
  for (let i = same; i < oldNames.length; i++) changes.property(id, oldNames[i], undefined);
  for (let i = same; i < names.length; i++) changes.property(id, names[i], after[names[i]]);
}

const reconciler = createReconciler({
  supportsMutation: true,
  supportsPersistence: false,
  supportsHydration: false,
  isPrimaryRenderer: true,
  noTimeout: -1,
  scheduleTimeout: setTimeoutMissing,
  cancelTimeout: noop,
  getRootHostContext: none,
  getChildHostContext: (parent) => parent,
  getPublicInstance: (instance) => instance,
  prepareForCommit: none,
  resetAfterCommit: noop,
  preparePortalMount: noop,
  createInstance(type, props) {
    const id = nextId++;
    changes.create(id, type);
    writeStyle(id, {}, props.style ?? {});
    if (isText(props.children)) changes.text(id, String(props.children));
    return id;
  },
  createTextInstance(text) {
    throw new Error(`text outside <text>: ${JSON.stringify(text)}`);
  },
  appendInitialChild: (parent, child) => changes.insert(parent, child, 0),
  appendChild: (parent, child) => changes.insert(parent, child, 0),
  insertBefore: (parent, child, before) => changes.insert(parent, child, before),
  removeChild: (parent, child) => changes.remove(parent, child),
  appendChildToContainer: (_, child) => changes.root(child),
  insertInContainerBefore: (_, child) => changes.root(child),
  removeChildFromContainer: () => changes.root(0),
  clearContainer: noop,
  finalizeInitialChildren: never,
  shouldSetTextContent: (_, props) => isText(props.children),
  resetTextContent: (id) => changes.text(id, ""),
  commitTextUpdate: noop,
  commitUpdate(id, _type, before, after) {
    writeStyle(id, before.style ?? {}, after.style ?? {});
    if (after.children !== before.children && isText(after.children)) changes.text(id, String(after.children));
  },
  hideInstance: noop,
  unhideInstance: noop,
  detachDeletedInstance: noop,
  getInstanceFromNode: none,
  getInstanceFromScope: none,
  prepareScopeUpdate: noop,
  beforeActiveInstanceBlur: noop,
  afterActiveInstanceBlur: noop,
  setCurrentUpdatePriority: (value) => {
    priority = value;
  },
  getCurrentUpdatePriority: () => priority,
  resolveUpdatePriority: () => priority || DefaultEventPriority,
  resolveEventType: none,
  resolveEventTimeStamp: () => -1.1,
  shouldAttemptEagerTransition: never,
  trackSchedulerEvent: noop,
  requestPostPaintCallback: noop,
  maySuspendCommit: never,
  maySuspendCommitOnUpdate: never,
  maySuspendCommitInSyncRender: never,
  preloadInstance: () => true,
  startSuspendingCommit: noop,
  suspendInstance: noop,
  waitForCommitToBeReady: none,
  getSuspendedCommitReason: none,
  NotPendingTransition: null,
  HostTransitionContext: createContext(null),
  resetFormInstance: noop,
});

function setTimeoutMissing() {
  throw new Error("this synchronous scene must not schedule a timeout");
}

const rethrow = (error) => {
  throw error;
};

export function createRoot() {
  const container = reconciler.createContainer({}, ConcurrentRoot, null, false, null, "", rethrow, rethrow, rethrow, noop);
  return {
    render(element) {
      reconciler.updateContainerSync(element, container, null, null);
      reconciler.flushSyncWork();
      reconciler.flushPassiveEffects();
    },
  };
}
