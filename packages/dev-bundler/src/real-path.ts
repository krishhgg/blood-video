import { realpathSync } from "node:fs";

/** Follows links and gives each name its spelling on disk. The plain realpathSync keeps the spelling it is given, and macOS finds a file under any. */
export const realPath: (path: string) => string = realpathSync.native;
