# Bundle, version 0

The bundler writes a folder. Everything after it reads that folder and nothing else from the project. `bundle.json` lists every file:

```json
{
  "version": 0,
  "script": { "path": "bundle.js", "bytes": 6, "sha256": "…" },
  "source_map": { "path": "bundle.js.map", "bytes": 3, "sha256": "…" },
  "stylesheets": [
    {
      "file": { "path": "styles/0.css", "bytes": 3, "sha256": "…" },
      "source_map": { "path": "styles/0.css.map", "bytes": 7, "sha256": "…" }
    }
  ],
  "assets": [
    {
      "url": "public/logo.png",
      "file": { "path": "assets/logo.png", "bytes": 4, "sha256": "…" }
    }
  ]
}
```

The file follows [the JSON rules](README.md#rules-for-json), so a bundle has exactly one `bundle.json`. It is shown here with line breaks.

- **script** is one UTF-8 script with no `import` or `export`. It holds the project, React and our writing API.
- **source_map** is a version 3 source map for the script. Its source paths are relative to the project root and use `/`. Some characters in them, such as `é`, `#` and `%`, are percent-encoded, as in a URL. They name the files that were bundled: for a package the installed file, and for generated code the generated file, even if these come with source maps of their own. `sourcesContent` has the text of each of them, but not the source map that a file carries in itself. That is cut out, up to 100 times in one file and in `data:` URLs with up to 7 others inside each other. Beyond that, or if the two cannot be told apart, the text is `null` and the bundler gives the warning BV1023 with the file and the reason. No source names a private folder outside the project. A file of a package that is linked from outside has the path that leads to it through `node_modules`. Only two kinds of paths start with `../`: into a `node_modules` folder above the root, where the installed packages often lie in a repository with several projects, and into a folder that the user has allowed by name. A source is `null`, without a text, if the project has no path to the file, or if the bundler cannot show that its name and text are from a file of the bundle. Diagnostics use it to name the user's file and line.
- **stylesheets** are in cascade order. Each has a source map of its own, with the same kind of paths, so that a diagnostic can name the file and line of a rule. It has no `sourcesContent`, and its `names` are empty. No source leads out of the project: a file of a package that is linked from outside has its path in `node_modules`, or `null` if the project has no such path to it. A source is also `null` as in the script's map, and if it is not a file but a `data:` URL. For compiled CSS, such as the output of Tailwind, it names the compiled file, even if that comes with a source map. Two things are known about `@import` with a condition, such as `@import "a.css" print`: the `@media` rule that the bundler makes from the condition has the position of the start of the imported file, not of the `@import`, and a file that is imported under two conditions is in the sheet twice, with the same positions.
- **assets** holds every image, font, video and sound. For each font in the bundle whose content is that of a file in the [font lock file](font-lock.md), the assets also hold the licence of its family. The licences of other fonts are up to the project. `url` is the exact string the script uses, such as an image's `src` or an audio record's `asset`. Assets are sorted by the UTF-8 bytes of `url`, and each URL appears once. Two URLs may share a file.
- **path** is relative to the folder that holds `bundle.json` and uses `/`. It cannot contain `..`, `.`, empty parts, `:`, `\` or control characters (U+0000 to U+001F and U+007F to U+009F).
- **bytes** is the file size, at most 2^53 − 1.
- **sha256** is 64 lowercase hex digits. The DisplayList names images and fonts by this hash. Check it with `BundleFile.matches` when you load a file.

`SheetMap` in `pkg/contract` reads the map of a style sheet. `SheetMap.read(json, sheet)` checks the whole map against the text of the sheet, and `find(at)` gives the `SourcePos` for a byte of the sheet, or none if the map has nothing there: for the bundler's own comments and for a source that is `null`. A segment counts up to the next one in its line. Only a line feed ends a line of the sheet, and columns in the map are UTF-16 units. The map is not trusted. A map over 16 MiB, one with other keys than `version`, `sources`, `names` and `mappings`, one with a position outside the sheet or out of order, or a source name that is not a path inside the project is an error, and so is a byte outside the sheet.

The SHA-256 of `bundle.json` identifies the whole bundle.

The reader does not open the listed files, so the loader must report a missing or changed one.

The golden file is `bundle.json`.
