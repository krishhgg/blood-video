// What `react-dom` has, without a page. Many packages import more of it than they use, so each part is here, and one that
// needs a page is an error only when it is called. See https://react.dev/reference/react-dom.
import { createElement, type ReactElement, version } from "react";
import { callingPackage } from "./caller.ts";
import { refuse } from "./problem.ts";
import { flushSync, PORTAL } from "./reconciler.ts";

export { flushSync, version };

/** React puts all updates into batches by itself. */
export const unstable_batchedUpdates = <A, R>(change: (value: A) => R, value: A): R => change(value);

/** Not an error yet: only where the element is in the tree does the report get a place in the project. */
export const createPortal = (children: unknown, _container?: unknown, key?: string | null): ReactElement =>
  createElement(PORTAL, { key: key ?? null, within: children, by: callingPackage() });

/** Hints that a file or a server will be needed soon. They change when something loads and not what is shown. */
const hint = (..._: unknown[]): void => {};
export { hint as preconnect, hint as prefetchDNS, hint as preload, hint as preloadModule };

export function needsPage(name: string, what: string, fix: string) {
  return (..._: unknown[]): never => {
    const by = callingPackage();
    return refuse("reactDom", name, `${what}, and there is no page here${by === null ? "" : `. The npm package "${by}" calls it`}`, fix);
  };
}
const NO_FORMS = "Nobody sends a form in a video. Remove the call and show the state that you need.";
const LOAD_IT = "Import the style sheet or the script in the project.";
export const preinit = needsPage("react-dom: preinit", "it adds a style sheet or a script to a page", LOAD_IT);
export const preinitModule = needsPage("react-dom: preinitModule", "it adds a script to a page", LOAD_IT);
export const requestFormReset = needsPage("react-dom: requestFormReset", "it resets a form in a page", NO_FORMS);
export const useFormState = needsPage("react-dom: useFormState", "it follows a form in a page", NO_FORMS);
export const useFormStatus = needsPage("react-dom: useFormStatus", "it follows a form in a page", NO_FORMS);

export default { createPortal, flushSync, preconnect: hint, prefetchDNS: hint, preinit, preinitModule, preload: hint, preloadModule: hint, requestFormReset, unstable_batchedUpdates, useFormState, useFormStatus, version };
