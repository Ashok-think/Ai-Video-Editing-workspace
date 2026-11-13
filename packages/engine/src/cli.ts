import { readFile, mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { performance } from "node:perf_hooks";
import { findComposition, secondsToTicks, summarizeProject } from "@layerstage/core";
import { decodeVideoFrames, exportPng, exportVideo, type ExportReport, type VideoFormat } from "./export.ts";
import { resolveFfmpeg } from "./ffmpeg.ts";
import { ProjectLoadError, ProjectStore } from "./store.ts";

const HELP = `layerstage: local editable media workspace CLI

Usage:
  layerstage validate <project-dir>
  layerstage info <project-dir>
  layerstage patch <project-dir> <patch.json>
  layerstage export <project-dir> --composition <id> [--format png|mp4|webm] [--time <seconds>] [--out <file-name>]
  layerstage verify <video-file>
  layerstage ffmpeg
  layerstage bench <project-dir> [--runs <n>]

Exports are written to <project-dir>/exports/ with a .report.json next to each file.
`;

function print(value: unknown) {
  process.stdout.write(`${typeof value === "string" ? value : JSON.stringify(value, null, 2)}\n`);
}

async function exportOne(store: ProjectStore, compositionId: string, format: "png" | VideoFormat, opts: { time?: number; out?: string } = {}): Promise<ExportReport> {
  const project = store.project;
  const comp = findComposition(project, compositionId);
  if (!comp) throw new Error(`Unknown composition "${compositionId}". Known: ${project.compositions.map((c) => c.composition_id).join(", ")}`);
  const name = opts.out ?? `${compositionId}-r${project.revision}.${format}`;
  const output = await store.exportPath(name);
  if (format === "png") return exportPng(store.dir, project, compositionId, output, secondsToTicks(opts.time ?? 0));
  return exportVideo(store.dir, project, compositionId, output, {
    format,
    onProgress: (f, total) => {
      if (process.stderr.isTTY && (f % 10 === 0 || f === total)) process.stderr.write(`\r  frame ${f}/${total}`);
    },
  }).finally(() => {
    if (process.stderr.isTTY) process.stderr.write("\n");
  });
}

async function bench(dir: string, runs: number) {
  const machine = {
    platform: `${os.platform()} ${os.release()}`,
    arch: os.arch(),
    cpu: os.cpus()[0]?.model ?? "unknown",
    logical_cpus: os.cpus().length,
    total_memory_gib: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
    node: process.version,
  };
  const t0 = performance.now();
  const store = await ProjectStore.open(dir);
  const openMs = performance.now() - t0;
  const results: Record<string, unknown>[] = [];
  for (const comp of store.project.compositions) {
    const formats: ("png" | VideoFormat)[] = comp.kind === "image" ? ["png"] : ["png", "mp4", "webm"];
    for (const format of formats) {
      for (let run = 1; run <= runs; run++) {
        const report = await exportOne(store, comp.composition_id, format, { out: `bench-${comp.composition_id}-${run}.${format}` });
        results.push({
          composition: comp.composition_id,
          format,
          run,
          frames: report.frames,
          total_ms: Math.round(report.timings_ms.total),
          ms_per_frame: Math.round(report.ms_per_frame * 100) / 100,
          encode_wait_ms: Math.round(report.timings_ms.encode_wait),
          peak_rss_mib: report.peak_rss_mib,
          bytes: report.bytes,
          ...(report.encoder ? { encoder: report.encoder } : {}),
        });
      }
    }
  }
  const ffmpeg = await resolveFfmpeg().catch(() => undefined);
  const out = {
    measured_at: new Date().toISOString(),
    machine,
    project_open_ms: Math.round(openMs),
    ffmpeg: ffmpeg ? { version: ffmpeg.version, license: ffmpeg.license, source: ffmpeg.source } : null,
    results,
  };
  const file = path.resolve("bench-results", `bench-${os.hostname().replace(/[^a-z0-9-]/gi, "")}.local.json`);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(out, null, 2)}\n`);
  print(out);
  process.stderr.write(`Saved ${file}\n`);
}

async function main(argv: string[]) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      composition: { type: "string", short: "c" },
      format: { type: "string", short: "f" },
      time: { type: "string", short: "t" },
      out: { type: "string", short: "o" },
      runs: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  const [command, ...rest] = positionals;
  if (!command || values.help) return print(HELP);

  switch (command) {
    case "validate": {
      const store = await ProjectStore.open(requireArg(rest[0], "project-dir"));
      const assetIssues = await store.verifyAssets();
      if (assetIssues.length) {
        print({ ok: false, issues: assetIssues });
        process.exitCode = 1;
      } else print({ ok: true, revision: store.project.revision });
      return;
    }
    case "info": {
      const store = await ProjectStore.open(requireArg(rest[0], "project-dir"));
      return print(summarizeProject(store.project));
    }
    case "patch": {
      const store = await ProjectStore.open(requireArg(rest[0], "project-dir"));
      const patch = JSON.parse(await readFile(requireArg(rest[1], "patch.json"), "utf8"));
      const result = await store.apply(patch);
      if (!result.ok) process.exitCode = 1;
      return print(result.ok ? { ok: true, revision: result.revision, diff: result.diff } : result);
    }
    case "export": {
      const store = await ProjectStore.open(requireArg(rest[0], "project-dir"));
      const compositionId = requireArg(values.composition, "--composition");
      const comp = findComposition(store.project, compositionId);
      const format = (values.format ?? (comp?.kind === "video" ? "mp4" : "png")) as "png" | VideoFormat;
      if (!["png", "mp4", "webm"].includes(format)) throw new Error(`Unknown format "${format}"`);
      const opts: { time?: number; out?: string } = {};
      if (values.time !== undefined) opts.time = Number(values.time);
      if (values.out !== undefined) opts.out = values.out;
      return print(await exportOne(store, compositionId, format, opts));
    }
    case "verify": {
      const decoded = await decodeVideoFrames(requireArg(rest[0], "video-file"));
      return print({ ok: true, frames: decoded.frames, first_frame_md5: decoded.frameHashes[0] });
    }
    case "ffmpeg":
      return print(await resolveFfmpeg());
    case "bench":
      return bench(requireArg(rest[0], "project-dir"), Number(values.runs ?? 2));
    default:
      throw new Error(`Unknown command "${command}"\n\n${HELP}`);
  }
}

function requireArg(value: string | undefined, name: string): string {
  if (!value) throw new Error(`Missing ${name}\n\n${HELP}`);
  return value;
}

main(process.argv.slice(2)).catch((error) => {
  if (error instanceof ProjectLoadError && error.issues.length) print({ ok: false, error: error.message, issues: error.issues });
  else process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
