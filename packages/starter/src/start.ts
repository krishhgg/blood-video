#!/usr/bin/env node
// What `npx` starts. It finds the program for this system, tells it where the bundler is, and ends as the program does.
// It runs only from the package that scripts/compile.ts makes.
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { delimiter, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { type Machine, refusal } from "./system.ts";

const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

function thisMachine(): Machine {
  const { platform, arch } = process;
  const machine = { node: process.versions.node, platform, arch };
  if (platform !== "linux") return machine;
  // Without this the report looks up the names of open connections.
  Object.assign(process.report, { excludeNetwork: true });
  const { header } = process.report.getReport() as { header: { glibcVersionRuntime?: string } };
  let flags: string[] | undefined;
  try {
    flags = /^(?:flags|Features)\s*:(.*)$/m.exec(readFileSync("/proc/cpuinfo", "utf8"))?.[1]?.trim().split(/\s+/);
  } catch {
    // Then nobody can say it, and the program is tried.
  }
  return { ...machine, glibc: header.glibcVersionRuntime, flags };
}

function program(name: string, system: string): string | undefined {
  try {
    return createRequire(import.meta.url).resolve(`${name}-${system}/bin/blood-video`);
  } catch {
    return undefined;
  }
}

function stop(message: string): void {
  console.error(message);
  process.exitCode = 1;
}

function start(name: string, path: string): void {
  // The program starts the bundler with `node`, and that has to be the Node that was checked here.
  const PATH = [dirname(process.execPath), process.env["PATH"]].filter(Boolean).join(delimiter);
  // Before the program starts: a signal in between would end only the starter, and the program would go on alone.
  // Node calls a listener only after this function has ended, so `child` is always there.
  const pass = (signal: NodeJS.Signals) => void child.kill(signal);
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
  for (const signal of signals) process.on(signal, pass);
  const child = spawn(path, process.argv.slice(2), { stdio: "inherit", env: { ...process.env, PATH, BLOOD_VIDEO_BUNDLER: file("../../dev-bundler/src/cli.js") } });
  child.on("error", ({ message }) => stop(`${name} cannot start its program: ${message}`));
  child.on("exit", (code, signal) => {
    for (const each of signals) process.off(each, pass);
    // A shell tells a stopped program from one that failed only by the signal itself.
    if (signal !== null) process.kill(process.pid, signal);
    else process.exitCode = code ?? 1;
  });
}

const { name, engines } = JSON.parse(readFileSync(file("../../package.json"), "utf8")) as { name: string; engines: { node: string } };
const machine = thisMachine();
const system = `${machine.platform}-${machine.arch}`;
const refused = refusal(name, engines.node.replace(">=", ""), machine);
const path = program(name, system);
if (refused !== undefined) stop(refused);
else if (path === undefined) stop(`The package ${name}-${system} is not installed. It holds the program for this system, and ${name} asks for it as an optional dependency. An install with --omit=optional leaves it out. With npm, this adds it: npm install --include=optional`);
else start(name, path);
