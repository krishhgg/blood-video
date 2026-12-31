// Whether the program can run here. Without this a user would see a crash of the program, or nothing.
export interface Machine {
  node: string;
  platform: string;
  arch: string;
  /** Linux only. Without glibc (Alpine) it is undefined. */
  glibc?: string | undefined;
  /** What the processor can do, if Linux says it. */
  flags?: readonly string[] | undefined;
}

export const SYSTEMS = ["linux-x64", "linux-arm64", "darwin-arm64"] as const;
/**
 * The newest version that our programs ask for if they are built on Ubuntu 22.04 with Clang 18, for x64 and for arm64:
 *   objdump -T PROGRAM | grep -oE 'GLIBC_[0-9.]+' | sort -Vu | tail -1
 * A build on Ubuntu 24.04 asks for 2.38. So the release has to be built on 22.04, or this number has to change.
 */
const GLIBC = "2.34";
/**
 * Blood builds programs for x86-64-v3 if nothing else is asked for, and we ask for nothing else:
 *   https://github.com/anomalyco/blood/blob/v0.0.23/docs/blood-defaults.md#cpu
 * What that is: https://clang.llvm.org/docs/UsersManual.html#x86. Here are the names that /proc/cpuinfo has for it. LZCNT
 * is "abm" there, and "lzcnt" is taken too. XSAVE is left out, because AVX does not work without it.
 */
const X64_V3 = ["avx", "avx2", "bmi1", "bmi2", "f16c", "fma", "lzcnt", "movbe"];
/**
 * On Linux arm64 Blood builds for Armv8.2 with dot product and LSE atomics, by the same page. The kernel calls these two
 * HWCAP_ASIMDDP and HWCAP_ATOMICS: https://docs.kernel.org/arch/arm64/elf_hwcaps.html. /proc/cpuinfo has these names in
 * small letters, without HWCAP_. Blood's README names a Raspberry Pi 5 as new enough.
 */
const ARM = ["asimddp", "atomics"];

const older = (version: string, than: string): boolean => {
  const [a, b] = [version, than].map((text) => text.split(".").map(Number)) as [number[], number[]];
  for (let i = 0; i < b.length; i++) if ((a[i] ?? 0) !== b[i]) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
};

/** Why `name` cannot run on this machine, with the way out. `node` is the oldest version of Node that it takes. */
export function refusal(name: string, node: string, machine: Machine): string | undefined {
  const { platform, arch, glibc, flags } = machine;
  if (older(machine.node, node)) return `${name} needs Node ${node} or newer, and this is ${machine.node}. Install a newer Node.`;
  if (platform === "darwin" && arch === "x64") return `${name} has no program for Intel Macs, or for a Node that is made for them. On a Mac with an Apple chip, install the arm64 version of Node.`;
  if (!SYSTEMS.some((system) => system === `${platform}-${arch}`)) return `${name} has no program for this system (${platform} ${arch}). It runs on Linux with an x64 or arm64 processor, and on Macs with an Apple chip.`;
  if (platform !== "linux") return undefined;
  if (glibc === undefined) return `${name} needs a Linux with glibc, and this one has another C library, as Alpine does. Use a system or an image with glibc, for example Debian 12 or Ubuntu 22.04.`;
  if (older(glibc, GLIBC)) return `${name} needs glibc ${GLIBC} or newer, and this system has ${glibc}. Use a newer system, for example Debian 12 or Ubuntu 22.04.`;
  if (flags === undefined) return undefined;
  const missing = (arch === "x64" ? X64_V3 : ARM).filter((flag) => !flags.includes(flag) && !(flag === "lzcnt" && flags.includes("abm")));
  const needs = arch === "x64" ? "AVX2 and the rest of x86-64-v3" : "Armv8.2 and dot product";
  if (missing.length > 0) return `${name} needs a processor with ${needs}, and this one does not show: ${missing.join(", ")}. Use another computer${arch === "x64" ? "" : ", for example a Raspberry Pi 5 in place of a 4"}. A virtual machine can hide what its processor can do, and its settings can change that.`;
  return undefined;
}
