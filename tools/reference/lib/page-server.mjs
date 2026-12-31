import { createServer } from "node:http";
import { extname } from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml",
  ".ttf": "font/ttf", ".otf": "font/otf", ".woff": "font/woff", ".woff2": "font/woff2",
};

/** Serves what `find` gives for a path, to this computer only. Null means that there is no such file. */
export async function serve(find) {
  const server = createServer((request, response) => {
    // With these two, the browser tells the page its time in steps of 0.005 ms and not of 0.1 ms. CSS animations run by the same steps.
    response.setHeader("cross-origin-opener-policy", "same-origin");
    // "credentialless" still lets a project show a picture from another server.
    response.setHeader("cross-origin-embedder-policy", "credentialless");
    const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
    const body = find(path);
    response.statusCode = body === null ? 404 : 200;
    response.setHeader("content-type", TYPES[path.endsWith("/") ? ".html" : extname(path).toLowerCase()] ?? "application/octet-stream");
    response.end(body ?? "");
  });
  await new Promise((done, failed) => server.once("error", failed).listen(0, "127.0.0.1", done));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((done) => (server.close(done), server.closeAllConnections())),
  };
}
