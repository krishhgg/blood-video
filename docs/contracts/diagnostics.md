# Diagnostics, version 0

A diagnostic says what cannot be rendered as written, where it is and how to fix it. Every part reports problems this way.

| Field | Meaning |
|---|---|
| `code` | `BV1000` to `BV9999` |
| `severity` | `error`: the output would be wrong or missing, so rendering stops. `warning`: the output is right. |
| `feature` | What the user wrote, such as `mix-blend-mode`. Not empty. |
| `message` | What is wrong with it. Not empty. |
| `source` | `file`, `line`, `column` as in [SceneOps](scene-ops.md), or none |
| `fix` | What to change. Empty when no fix is known. |

## Text

```text
src/Title.tsx:12:5: error[BV2001]: mix-blend-mode: this CSS property is not supported
  fix: Remove it, or blend the layers in an image.
```

The position is left out when there is none, and so is the fix line. Control characters (U+0000 to U+001F and U+007F to U+009F) are printed as spaces. The text form is for people. Tools should read the JSON.

## JSON

A report follows [the JSON rules](README.md#rules-for-json). It is shown here with line breaks:

```json
{
  "version": 0,
  "diagnostics": [
    {
      "code": "BV2001",
      "severity": "error",
      "feature": "mix-blend-mode",
      "message": "this CSS property is not supported",
      "source": { "file": "src/Title.tsx", "line": 12, "column": 5 },
      "fix": "Remove it, or blend the layers in an image."
    }
  ]
}
```

`source` is `null` when there is no position.

## Codes

| Range | Area |
|---|---|
| BV1000–1999 | bundling and modules |
| BV2000–2999 | CSS |
| BV3000–3999 | elements and components |
| BV4000–4999 | text and fonts |
| BV5000–5999 | layout and drawing |
| BV6000–6999 | encoding and files |
| BV7000–7999 | audio |
| BV8000–8999 | not assigned |
| BV9000–9999 | internal errors |

A code keeps its meaning forever. Add yours here in the pull request that first reports it.

| Code | Meaning |
|---|---|
| BV1001 | `remotion` or `@remotion/*` import that we do not provide |
| BV1002 | Name that our API does not export |
| BV1003 | File of the npm package reached through an alias, a link or a file path |
| BV1004 | Import not found |
| BV1005 | Node built-in module |
| BV1006 | `react-dom`, which needs a browser |
| BV1007 | File type that cannot be imported |
| BV1008 | Import suffix, such as `?raw` |
| BV1009 | `import()` or `require()` with a computed path. A warning in a dependency, where it may never run. |
| BV1010 | `import.meta` |
| BV1011 | Top-level `await` |
| BV1012 | JSX runtime other than React's |
| BV1013 | Tailwind source that is not compiled |
| BV1014 | `url(/…)` in CSS |
| BV1015 | React major version that we do not support |
| BV1016 | PostCSS settings or a bundler override in `remotion.config.ts`. They are not applied. |
| BV1017 | Code that does not parse |
| BV1018 | Wrong bundler option |
| BV1019 | Code that parses but is probably a mistake |
| BV1020 | File outside the project root |
| BV2001 | CSS property not supported |
| BV9002 | Scene message does not fit the element tree |
| BV3001 | A component threw an error |
| BV3002 | The project called `cancelRender()` |
| BV3003 | Part of an API function not supported |
| BV3004 | Prop of a component not supported |
| BV3005 | Event that never happens |
| BV3006 | Use of a DOM element through a ref |
| BV3007 | Part of the browser that does not exist |
| BV3008 | Value that differs between runs, such as the time |
| BV3009 | Nothing is left that could finish the frame |
| BV3010 | Composition missing or not valid |
| BV3011 | Style value that is not valid CSS |
| BV3012 | HTML text as content |
| BV3013 | Component that changes its state without end |
| BV3014 | Timer still running when the frame was complete |
| BV4001 | Font source not supported |
| BV4002 | Font that could not be loaded |
| BV7001 | Sound not supported |
| BV9001 | Message larger than the contract allows |
| BV2002 | CSS value not supported |
| BV2003 | Class on an element, while style sheets are not applied |
| BV3020 | Element not supported |
| BV3021 | Attribute not supported |
| BV5001 | Layout of this kind not supported |
| BV5002 | Layout takes too many steps |
| BV5003 | Image missing, or not among the loaded files |
| BV9002 | Scene message does not fit the element tree |
| BV6001 | H.264 needs the OpenH264 library, which is not installed |
| BV6002 | The OpenH264 library is turned off |
| BV6003 | The OpenH264 file is damaged or not the pinned version |
| BV6004 | The system cannot load the OpenH264 library, or the library does not work as expected |
| BV6005 | No H.264 encoder for this kind of computer |
| BV6006 | Cannot use the folder or file of the OpenH264 library |
| BV6007 | The OpenH264 download failed or was not the pinned file |
| BV6008 | The H.264 encoder does not take this picture size or setting |
| BV1030 | File of the bundle missing or changed |
| BV1031 | The development bundler cannot run |
| BV3030 | The code of the project failed |
| BV3031 | `--props` is not valid |
| BV5010 | Cannot be drawn yet |
| BV5011 | Frame that cannot be drawn |
| BV3032 | A part of the frames was not checked |
| BV6020 | The output cannot be written |
| BV6021 | Stopped by the user |
| BV9003 | A message inside the program that does not fit |

The golden files `diagnostics.json` and `diagnostics.txt` also use BV9000, only to test escapes.
