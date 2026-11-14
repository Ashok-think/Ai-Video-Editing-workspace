/**
 * Runs exports in an Electron utility process so rendering hundreds of frames
 * never blocks the main process or the editor UI.
 */
import { ProjectStore, exportPng, exportVideo } from "@layerstage/engine";

export interface ExportJob {
  dir: string;
  composition_id: string;
  format: "png" | "mp4" | "webm";
  tick?: number;
  label: "never" | "ai" | "always";
}

export type WorkerMessage =
  | { type: "progress"; frame: number; total: number }
  | { type: "done"; output: string; frames: number; seconds: number; encoder?: string; licensing_note?: string; credits: string; label?: string }
  | { type: "error"; error: string };

const port = process.parentPort;

port.on("message", async (event) => {
  const job = event.data as ExportJob;
  const post = (message: WorkerMessage) => port.postMessage(message);
  try {
    const store = await ProjectStore.open(job.dir);
    const project = store.project;
    const suffix = job.format === "png" && job.tick ? `-f${job.tick}` : "";
    const output = await store.exportPath(`${job.composition_id}-r${project.revision}${suffix}.${job.format}`);
    const report =
      job.format === "png"
        ? await exportPng(store.dir, project, job.composition_id, output, job.tick ?? 0, undefined, { label: job.label })
        : await exportVideo(store.dir, project, job.composition_id, output, {
            format: job.format,
            label: job.label,
            onProgress: (frame, total) => {
              if (frame % 5 === 0 || frame === total) post({ type: "progress", frame, total });
            },
          });
    post({
      type: "done",
      output: report.output,
      frames: report.frames,
      seconds: Math.round(report.timings_ms.total) / 1000,
      ...(report.encoder ? { encoder: report.encoder } : {}),
      ...(report.licensing_note ? { licensing_note: report.licensing_note } : {}),
      credits: report.credits.text,
      ...(report.credits.label ? { label: report.credits.label } : {}),
    });
  } catch (error) {
    post({ type: "error", error: error instanceof Error ? error.message : String(error) });
  }
});
