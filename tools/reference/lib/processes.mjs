import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { cpus } from "node:os";

const onLinux = process.platform === "linux";

/** Every process as { pid, parent, rss, command }, with rss in bytes. */
function list() {
  if (!onLinux) {
    return execFileSync("ps", ["-axo", "pid=,ppid=,rss=,command="], { encoding: "utf8", maxBuffer: 1 << 26 })
      .split("\n")
      .map((line) => line.match(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/))
      .filter(Boolean)
      .map(([, pid, parent, rss, command]) => ({ pid: +pid, parent: +parent, rss: rss * 1024, command }));
  }
  const found = [];
  for (const pid of readdirSync("/proc")) {
    if (!/^\d+$/.test(pid)) continue;
    try {
      const status = readFileSync(`/proc/${pid}/status`, "utf8");
      found.push({
        pid: +pid,
        parent: +status.match(/^PPid:\s+(\d+)/m)[1],
        rss: (status.match(/^VmRSS:\s+(\d+)/m)?.[1] ?? 0) * 1024,
        command: readFileSync(`/proc/${pid}/cmdline`, "utf8").replaceAll("\0", " ").trim(),
      });
    } catch {
      // It ended while we were reading.
    }
  }
  return found;
}

/** The process and everything it started, directly or not. */
export function tree(root, all = list()) {
  const children = Map.groupBy(all, (p) => p.parent);
  const found = all.filter((p) => p.pid === root);
  for (const p of found) found.push(...(children.get(p.pid) ?? []));
  return found;
}

/**
 * Memory with shared pages split between the processes that use them. Linux only.
 * A process that has just ended holds none, so it counts as 0. null means that it is alive and we may not read it.
 */
function proportional(pid) {
  try {
    return readFileSync(`/proc/${pid}/smaps_rollup`, "utf8").match(/^Pss:\s+(\d+)/m)[1] * 1024;
  } catch {
    try {
      return /^VmRSS:\s+[1-9]/m.test(readFileSync(`/proc/${pid}/status`, "utf8")) ? null : 0;
    } catch {
      return 0;
    }
  }
}

/** Samples a process tree until stop() is called, and keeps the peaks. */
export function watchMemory(root, interval = 100) {
  const peak = { rss: 0, pss: onLinux ? 0 : null, processes: 0, samples: 0, pssUnreadable: 0, interval };
  const sample = () => {
    const found = tree(root).filter((p) => p.rss > 0);
    if (found.length === 0) return;
    peak.samples++;
    peak.processes = Math.max(peak.processes, found.length);
    peak.rss = Math.max(peak.rss, found.reduce((sum, p) => sum + p.rss, 0));
    if (onLinux) {
      const parts = found.map((p) => proportional(p.pid));
      if (parts.includes(null)) peak.pssUnreadable++;
      else peak.pss = Math.max(peak.pss, parts.reduce((a, b) => a + b, 0));
    }
  };
  sample();
  const timer = setInterval(sample, interval);
  return () => {
    clearInterval(timer);
    return peak;
  };
}

/** The processor's name. Linux on arm64 often has no name, only the maker's and the part's number. */
export function processor(model = cpus()[0]?.model, cpuinfo = onLinux ? readFileSync("/proc/cpuinfo", "utf8") : "") {
  const name = model?.trim();
  if (name && name !== "unknown") return name;
  const field = (key) => cpuinfo.match(new RegExp(`^${key}\\s*:\\s*(\\S+)`, "m"))?.[1];
  const [implementer, part] = [field("CPU implementer"), field("CPU part")];
  return implementer && part ? `no name given; implementer ${implementer}, part ${part}` : "not available";
}
