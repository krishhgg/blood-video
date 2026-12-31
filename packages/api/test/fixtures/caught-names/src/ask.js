/** Only tells the test which name it is, see caught-names.test.ts. */
export const ask = (name, use) => globalThis.__ask?.(name, use) ?? use();
