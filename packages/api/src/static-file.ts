// Sources: https://www.remotion.dev/docs/staticfile, and what is marked as recorded in test/observed-development.json.

// The bundler gives every file in public/ the same URL. See "Assets" in packages/dev-bundler/README.md.
const encode = (part: string) => encodeURIComponent(part).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** URL of a file in the project's public/ folder. */
export function staticFile(path: string): string {
  if (typeof path !== "string") throw new TypeError(`staticFile() needs the name of a file in public/, but got ${String(path)}`);
  const wrong = (why: string) => new Error(`staticFile("${path}"): ${why}`);
  if (/^https?:\/\//.test(path)) throw wrong("this is already a URL. Use it without staticFile().");
  if (/^\.\.?\//.test(path)) throw wrong("give the path inside public/, not a relative path.");
  // These two are recorded, development: which folders count, and that "/publicity/a.png" is refused as well.
  if (/^([A-Za-z]:[\\/]|\/(Users|home|var|etc|tmp|opt)\/)/.test(path)) throw wrong("give the path inside public/, not an absolute path.");
  if (path.startsWith("/public")) throw wrong("this looks like the result of staticFile() already. Leave out the first slash if it is not.");
  if (path.startsWith("public/")) throw wrong('leave out "public/".');
  return `/public/${path.replace(/^\/+/, "").split("/").map(encode).join("/")}`;
}
