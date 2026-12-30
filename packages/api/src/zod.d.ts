// What zod-types.ts uses of the project's zod, in version 3 and 4 alike. The types of the package itself need those of a browser.
interface Schema<T> {
  refine(check: (value: T) => boolean, options: { message: string }): Schema<T>;
}
export const z: { string(): Schema<string>; number(): Schema<number>; array<T>(item: Schema<T>): Schema<T[]> };
