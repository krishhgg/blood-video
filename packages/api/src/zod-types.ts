// The three types of @remotion/zod-types. "Docs" is https://www.remotion.dev/docs/zod-types, and "recorded" is what version 4.0.550
// says to values: test/observed-zod-types.json.
//
// `zod` is the one that the project has installed, because the types of two versions do not work together. Recorded: with zod 3 and
// with zod 4 the same values pass, and the messages about a wrong type are those of the project's zod.
import { z } from "zod";
import { isColor } from "./color-texts.ts";

/** Recorded: the text stays as it is. */
export const zColor = () => z.string().refine(isColor, { message: "Invalid color" });

/** Docs: a text that Remotion Studio shows in a larger field. Recorded: any text passes. */
export const zTextarea = () => z.string();

/** Recorded: any numbers, but as many as a square matrix has, and at least one. */
export const zMatrix = () => z.array(z.number()).refine((values) => values.length > 0 && Number.isInteger(Math.sqrt(values.length)), { message: "Invalid matrix, must be a square matrix" });
