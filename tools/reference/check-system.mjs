// Stops with an error if this is Linux x64, but not the system and the Node version that our stored recordings come from.
//
//   node tools/reference/check-system.mjs
//
// The capture scripts in this folder do it themselves. Run it before a script in pkg/*/testdata whose files will be stored.
import { checkSystem, system } from "./lib/system.mjs";

try {
  checkSystem();
  const { linux, platform, arch, node } = system();
  console.log(`${linux ?? platform} ${arch}, Node ${node}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
