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
const GLIBC = "2.34";
/** x86-64-v3, by the names of /proc/cpuinfo: the programs are built for it. */
const X64_V3 = ["avx", "avx2", "bmi1", "bmi2", "f16c", "fma", "abm", "movbe"];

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
  const missing = arch === "x64" && flags !== undefined ? X64_V3.filter((flag) => !flags.includes(flag)) : [];
  if (missing.length > 0) return `${name} needs a processor with AVX2 and the rest of x86-64-v3, and this one does not show: ${missing.join(", ")}. Use another computer. A virtual machine can hide what its processor can do, and its settings can change that.`;
  return undefined;
}
