/** Taken before window.ts puts something in its place, because not every engine has it. */
const OwnException = (globalThis as { DOMException?: new (message: string, name: string) => Error }).DOMException;
/** https://webidl.spec.whatwg.org/#idl-DOMException */
export const exception = (text: string, name: string, code: number): Error => (OwnException !== undefined ? new OwnException(text, name) : Object.assign(new Error(text), { name, code }));
const [nameOf, messageOf] = ["name", "message"].map((part) => (OwnException === undefined ? undefined : Object.getOwnPropertyDescriptor(OwnException.prototype, part)?.get));
/** A copy with nothing else that is written on it. Null for anything but an exception of the engine. */
export function copyOfException(one: object): Error | null {
  if (OwnException === undefined || nameOf === undefined || messageOf === undefined) return null;
  try {
    return new OwnException(Reflect.apply(messageOf, one, []) as string, Reflect.apply(nameOf, one, []) as string);
  } catch {
    return null;
  }
}
