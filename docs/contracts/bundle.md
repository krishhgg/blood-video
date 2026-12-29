# Bundle, version 0

The bundler writes a folder. Everything after it reads that folder and nothing else from the project. `bundle.json` lists every file:

```json
{
  "version": 0,
  "script": { "path": "bundle.js", "bytes": 6, "sha256": "…" },
  "source_map": { "path": "bundle.js.map", "bytes": 3, "sha256": "…" },
  "stylesheets": [{ "path": "styles/0.css", "bytes": 3, "sha256": "…" }],
  "assets": [
    {
      "url": "public/logo.png",
      "file": { "path": "assets/logo.png", "bytes": 4, "sha256": "…" }
    }
  ]
}
```

The real file is one line, with the keys in this order. All keys are required.

- **script** is one UTF-8 script with no `import` or `export`. It holds the project, React and our writing API.
- **source_map** is a version 3 source map for the script. Its source paths are relative to the project root and use `/`. Diagnostics use it to name the user's file and line.
- **stylesheets** are in cascade order.
- **assets** holds every image, font, video and sound. `url` is the exact string the script uses, such as an image's `src` or an audio record's `asset`. Assets are sorted by the UTF-8 bytes of `url`, and each URL appears once. Two URLs may share a file.
- **path** is relative to the folder that holds `bundle.json` and uses `/`. It cannot contain `..`, `.`, empty parts, `:`, `\` or control characters.
- **sha256** is 64 lowercase hex digits. The DisplayList names images and fonts by this hash. Check it with `BundleFile.matches` when you load a file.

The SHA-256 of `bundle.json` identifies the whole bundle.

The reader refuses unknown keys and manifests over 16 MiB. It does not open the listed files, so the loader must report a missing or changed one.

The golden file is `bundle.json`.
