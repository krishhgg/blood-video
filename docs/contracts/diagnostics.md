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
| BV2001 | CSS property not supported |
| BV6001 | H.264 needs the OpenH264 library, which is not installed |
| BV6002 | The OpenH264 library is turned off |
| BV6003 | The OpenH264 file is damaged or not the pinned version |
| BV6004 | The system cannot load the OpenH264 library, or the library does not work as expected |
| BV6005 | No H.264 encoder for this kind of computer |
| BV6006 | Cannot use the folder or file of the OpenH264 library |
| BV6007 | The OpenH264 download failed or was not the pinned file |
| BV6008 | The H.264 encoder does not take this picture size or setting |
| BV6009 | Other users could change the OpenH264 library or a folder above it, or it is a symbolic link |

The golden files `diagnostics.json` and `diagnostics.txt` also use BV9000, only to test escapes.
