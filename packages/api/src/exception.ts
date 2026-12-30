/** Taken before window.ts puts something in its place, because not every engine has it. */
const OwnException = (globalThis as { DOMException?: new (message: string, name: string) => Error }).DOMException;
/** https://webidl.spec.whatwg.org/#idl-DOMException */
export const exception = (text: string, name: string, code: number): Error => (OwnException !== undefined ? new OwnException(text, name) : Object.assign(new Error(text), { name, code }));
