// The exceptions of a browser: https://webidl.spec.whatwg.org/#idl-DOMException. If the time follows the video there is always such a class,
// because code asks `error instanceof DOMException && error.name === "AbortError"`. An engine that has one keeps it.
import { timeFollowsVideo } from "./host.ts";
import { refuse } from "./problem.ts";

type ExceptionClass = new (message?: string, name?: string) => Error;

/** #dfn-error-names-table, in the order of the numbers. The gaps are old: they have a constant, and no name gives them. */
const NAMES = "IndexSizeError,,HierarchyRequestError,WrongDocumentError,InvalidCharacterError,,NoModificationAllowedError,NotFoundError,NotSupportedError,InUseAttributeError,InvalidStateError,SyntaxError,InvalidModificationError,NamespaceError,InvalidAccessError,,TypeMismatchError,SecurityError,NetworkError,AbortError,URLMismatchError,,TimeoutError,InvalidNodeTypeError,DataCloneError".split(",");
const CONSTANTS = `INDEX_SIZE DOMSTRING_SIZE HIERARCHY_REQUEST WRONG_DOCUMENT INVALID_CHARACTER NO_DATA_ALLOWED NO_MODIFICATION_ALLOWED NOT_FOUND NOT_SUPPORTED INUSE_ATTRIBUTE
INVALID_STATE SYNTAX INVALID_MODIFICATION NAMESPACE INVALID_ACCESS VALIDATION TYPE_MISMATCH SECURITY NETWORK ABORT URL_MISMATCH QUOTA_EXCEEDED TIMEOUT INVALID_NODE_TYPE DATA_CLONE`.split(/\s+/);

function makeClass(): ExceptionClass {
  class DOMException extends Error {
    readonly #name: string;
    readonly #message: string;
    constructor(message: unknown = "", name: unknown = "Error") {
      super(); // Without the text, because the message is no property of its own.
      [this.#message, this.#name] = [String(message), String(name)];
    }
    static {
      const read = (name: string, get: (this: DOMException) => unknown) => Object.defineProperty(this.prototype, name, { get, enumerable: true, configurable: true });
      read("name", function () {
        return this.#name;
      });
      read("message", function () {
        return this.#message;
      });
      read("code", function () {
        // A browser has a class of its own for this one, and what it says here was not recorded.
        if (this.#name === "QuotaExceededError") refuse("browserGlobal", "code of a QuotaExceededError", "what a browser says there is not known here", "Compare its name.");
        return this.#name === "" ? 0 : NAMES.indexOf(this.#name) + 1;
      });
    }
  }
  const constants = Object.fromEntries(CONSTANTS.map((name, at) => [`${name}_ERR`, { value: at + 1, enumerable: true }]));
  Object.defineProperties(DOMException, constants);
  Object.defineProperties(DOMException.prototype, { ...constants, [Symbol.toStringTag]: { value: "DOMException", configurable: true } });
  return DOMException as ExceptionClass;
}
/** Taken before window.ts puts something in its place, because not every engine has it. */
const OfEngine = (globalThis as { DOMException?: ExceptionClass }).DOMException;
export const DOMException = OfEngine ?? (timeFollowsVideo ? makeClass() : undefined);

export const exception = (text: string, name: string, code: number): Error => (DOMException !== undefined ? new DOMException(text, name) : Object.assign(new Error(text), { name, code }));
const [nameOf, messageOf] = ["name", "message"].map((part) => (DOMException === undefined ? undefined : Object.getOwnPropertyDescriptor(DOMException.prototype, part)?.get));
/** A copy with nothing else that is written on it. Null for anything but such an exception. */
export function copyOfException(one: object): Error | null {
  if (DOMException === undefined || nameOf === undefined || messageOf === undefined) return null;
  try {
    return new DOMException(Reflect.apply(messageOf, one, []) as string, Reflect.apply(nameOf, one, []) as string);
  } catch {
    return null;
  }
}
