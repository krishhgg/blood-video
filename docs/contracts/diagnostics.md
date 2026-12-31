# Diagnostics, version 0

A diagnostic says what cannot be rendered as written, where it is and how to fix it. Every part reports problems this way.

| Field | Meaning |
|---|---|
| `code` | `BV1000` to `BV9999` |
| `severity` | `error`: the output would be wrong or missing, so rendering stops. `warning`: rendering never stops. The picture is right, unless the row of the code below says "the picture may differ". Then the message says what to look at. |
| `feature` | What the user wrote, such as `mix-blend-mode`. Not empty. |
| `message` | What is wrong with it. Not empty. |
| `source` | `file`, `line`, `column` as in [SceneOps](scene-ops.md), or none |
| `fix` | What to change. Empty when no fix is known. |
| `first_frame` | Optional: the first frame that has the problem, counted from 0 |
| `frames` | Optional: in how many frames it is, at least 1. Only together with `first_frame`. |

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

`first_frame` and `frames` are the only keys that can be missing. They come after `fix`, and are left out instead of being `null`. Only `render --json` writes them, and it says the same as its text:

| Text | JSON |
|---|---|
| `in 38 frames, first in frame 12` | `"first_frame":12,"frames":38` |
| `in frame 12` | `"first_frame":12,"frames":1` |
| `first in frame 12` | `"first_frame":12`. The number is not known, because the check ended early, or because the warning stays in every later frame of the same worker. |
| nothing | Neither. The problem belongs to no frame. |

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
| BV1004 | Import not found, or an `import` from an address that is still in the script |
| BV1005 | Node built-in module |
| BV1006 | Part of `react-dom` that needs a page. An error in the frame that needs it: for `createPortal` when its result is in the tree, for the other parts when they are called. An error when the bundle is made if it cannot work at all. A warning for each package whose code in the bundle can still reach such a part, or takes `react-dom` as a whole: the picture may differ, because the package may leave something out without a call. |
| BV1007 | File type that cannot be imported |
| BV1008 | Import suffix, such as `?raw` |
| BV1009 | `import()` or `require()` with a computed path. If the bundler cannot tell which files it loads, this is a warning in a dependency, where it may never run. If it finds an ES module that a CommonJS file cannot load this way, it is always an error. |
| BV1010 | `import.meta`. Only `import.meta.env` in a file below `node_modules` is a warning instead: it is `undefined`. There is one for each installed package, at the first place. A workspace package that is linked into `node_modules` has its files elsewhere, so there it is an error. |
| BV1011 | Top-level `await` |
| BV1012 | JSX runtime other than React's |
| BV1013 | Tailwind source that is not compiled, such as `@tailwind base` or `@import "tailwindcss"` |
| BV1014 | `url(/…)` in CSS. Only the path of a file from the project's folder works, such as `url(/src/a.png)`. It is refused too if `public/` has the same path, if the path has a `%`, or if `remotion.config.ts` sets another public folder or takes in something that is not read here, because then it is not known which file is meant. |
| BV1015 | React major version that we do not support |
| BV1016 | Bundler override in `remotion.config.ts` or a file of the project that it imports. It is not applied. A warning if the config takes in something that is not read here, and the project has settings for PostCSS. Also `setPublicDir` with another folder than `public/`, which is not used. A warning if it cannot be told which folder it is, for example because the path is computed or `Config` is passed on. |
| BV1017 | Code that does not parse |
| BV1018 | Wrong bundler option |
| BV1019 | Code that parses but is probably a mistake |
| BV1020 | File outside the project root and the folders of `--also-read` |
| BV1021 | The project's own code asks for something that only a browser has, such as `typeof window`, `"fetch" in globalThis` or `globalThis.matchMedia`. It is not here, or only if the time follows the video, so the code for a browser may not run. A warning, but the picture may differ. |
| BV1022 | A `react-is` older than 19 in the bundle. It takes no element of React 19 for an element. A warning, but the picture may differ. It names the packages whose files in the bundle import it. The code that needs it may have been dropped. Not reported if only `hoist-non-react-statics` 3.3.2 imports it, in one of the 24 releases from 16.7.0 to 18.3.1: on React 19.3.1 it copied the same statics as with `react-is` 19.3.1 between all pairs of a class, a function, `memo`, `forwardRef` and `memo(forwardRef())`. |
| BV1023 | Source text left out of the bundle's source map, because the source maps that the file carries in itself cannot be cut out. A warning, once for each file |
| BV1030 | File of the bundle missing or changed, or a bundle from another version |
| BV1031 | The development bundler cannot run |
| BV2001 | CSS property not supported |
| BV2002 | CSS value not supported |
| BV2003 | Class on an element in a frame that has a style sheet that is not read |
| BV2004 | Classes in a project where no style sheet has a rule, so they have no effect. A warning. |
| BV2006 | Animation of a style sheet that does something, and either there is no time of the video, or it has a value that is not supported in a keyframe |
| BV2007 | Transition that starts between two frames |
| BV2008 | Style sheet on another server, not loaded |
| BV2009 | Too large or too many style sheets, or too much work to find the rules for a frame |
| BV2010 | Name that a browser does not know. A warning. |
| BV2011 | Selector not supported, on an element that it might match |
| BV2012 | At-rule not supported, or its condition is not known |
| BV2013 | Rule that changes the page around the video |
| BV2014 | A package can make style sheets that are not seen, because the time does not follow the video, so the picture may differ. A warning, or an error if the project has thrown something |
| BV3001 | A component threw an error |
| BV3002 | The project called `cancelRender()` |
| BV3003 | Part of an API function not supported |
| BV3004 | Prop of a component not supported |
| BV3005 | Event that never happens |
| BV3006 | Use of a DOM element through a ref. If the time follows the video, only of a part that is not supported or whose result is not certain |
| BV3007 | Part of the browser that does not exist |
| BV3008 | Value that differs between runs, such as the time, a random number, or what a listener for `resize` has counted. An error in the project's own code. A warning if an npm package asks for it: the picture may differ. |
| BV3009 | Nothing is left that could finish the frame |
| BV3010 | Composition missing or not valid, or its id is there twice. Also a `calculateMetadata()` that throws or returns something that is not valid. Also one that is larger than a picture can be (`MAX_SIDE`), or whose frame rate is no fraction that a video can hold |
| BV3011 | Style value that is not valid CSS |
| BV3012 | HTML text as content, except in a `<style>` |
| BV3013 | Component that changes its state without end |
| BV3014 | Timer still running when the frame was complete. A warning: the picture may differ. |
| BV3015 | Built-in object of JavaScript, such as `Array.prototype`, that changed after the project was loaded |
| BV3016 | Component of `motion` or `framer-motion` that moves by real time. If the time follows the video, only one with a part that cannot work yet: `layoutId`, `drag` beside `layout`, an `exit` that runs, or `layout` if the host has no layout or the bundle does not say which code is that of the package |
| BV3017 | `random()` with a seed. The numbers are always the same, but they are not those of Remotion. A warning: the picture may differ. The message says what to look at. |
| BV3018 | Code that asked for a part of the browser and caught the error, so it may take another path than in Remotion. A warning: the picture may differ. It names the part, but not the frame or who asked. For `navigator`, one warning lists all names of the video that a page of Remotion has and ours does not. |
| BV3019 | Something that React 19 took away without an error, such as `defaultProps` of a function component. A warning: with React 19 the picture is the same in Remotion, but the project may have been written for React 18. |
| BV3020 | Element not supported |
| BV3021 | Attribute not supported |
| BV3030 | The code of the project failed |
| BV3031 | `--props` is not valid |
| BV3032 | The list of problems is not complete. A warning if only warnings are missing. An error if some frames were not checked, or if errors are missing. One frame reports up to 255 different problems of layout and painting, and then this one. |
| BV3033 | The project uses the time, and it follows the video. A warning that names the first call, and also the first that asks for a date: a video starts at 1 January 2026, 00:00 UTC. Only if the host lets the time follow the video |
| BV3034 | The project uses random numbers, and they are the same in every render. A warning that names the first call. Only if the host lets the time follow the video |
| BV3035 | Frame that comes too late for time that follows the video. It would need all frames before it |
| BV3036 | Size of an element behind a ref that is not certain, or that cannot be given at this moment. The message says why. Only if the host has a layout at hand |
| BV4001 | Font source not supported |
| BV4002 | Font that could not be loaded. Also when the host calls `poll()` again before it has answered any font of the list. |
| BV4003 | Font that a component added in an earlier frame but not in this one, which could use it |
| BV4004 | The first font named for this text is not loaded, or none is named |
| BV4005 | Bold or italic font file missing |
| BV4006 | Text that the font cannot set |
| BV4007 | Setting of a font not supported, such as a range of weights or `unicodeRange` |
| BV4008 | Font of the project whose family an `@font-face` in a style sheet has too. Fonts from style sheets are not loaded, and a browser may take that one |
| BV4009 | [Font lock file](font-lock.md) that is not valid |
| BV4010 | Font file that the project does not have, or a file in the font lock file that is missing or has changed |
| BV5001 | Layout of this kind not supported |
| BV5002 | Layout takes too many steps |
| BV5003 | Image missing, or not among the loaded files |
| BV5010 | Cannot be drawn yet |
| BV5011 | Frame that cannot be drawn |
| BV5012 | Picture that cannot be read |
| BV5013 | Drawn, but the picture may differ. A warning, and its message says what to look at. [css.md](../css.md#painting) says for each use how far it can be off |
| BV6005 | This version cannot write a video of this kind on this system |
| BV6020 | The output cannot be written |
| BV6021 | Stopped by the user |
| BV6022 | The thread of a worker cannot be started |
| BV6023 | Argument of the render command that is wrong, not known or not followed. An error if another film would come out. A warning if it is the same film. |
| BV6024 | The video encoder does not take this size, frame rate or frame |
| BV7001 | Sound not supported |
| BV9001 | Message larger than the contract allows |
| BV9002 | Scene message does not fit the element tree |
| BV9003 | The development bundler contradicts itself |
| BV9004 | A message inside the program that does not fit |

The golden files `diagnostics.json` and `diagnostics.txt` also use BV9000, only to test escapes.
