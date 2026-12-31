// What `react-dom/client` has. Both functions fill a page, so they are an error when they are called.
import { needsPage, version } from "./react-dom.ts";

const FIX = "Return the elements from the component instead of rendering them yourself.";
export const createRoot = needsPage("react-dom/client: createRoot", "it renders into a page", FIX);
export const hydrateRoot = needsPage("react-dom/client: hydrateRoot", "it renders into a page", FIX);
export { version };

export default { createRoot, hydrateRoot, version };
