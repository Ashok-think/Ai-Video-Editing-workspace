/**
 * Frame comments on disk and targeted revisions.
 *
 *   <project>/reviews/comments.json   layerstage.reviews v1 (see @layerstage/core review.ts)
 *
 * The person circles something at a frame (desktop viewer, or any client
 * through `ReviewStore.add`). An agent reads the comment as an EditRequest,
 * and applies its change with `applyReviewPatch`, which rejects any operation
 * outside the circled layers before the project is touched. After the patch,
 * `verifyPreserved` renders both revisions with the target layers hidden and
 * compares every frame, so "nothing else changed" is measured, not assumed.
 */
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";
import {
  REVIEW_FORMAT,
  ReviewFile,
  applyPatch,
  ReviewMark,
  audioClips,
  buildEditRequest,
  checkPatchScope,
  findComposition,
  frameCount,
  pickTargets,
  privateVariables,
  resolveMarkTargets,
  snapToFrame,
  ticksPerFrame,
  type EditRequest,
  type MarkCandidate,
  type PatchOp,
  type PatchResult,
  type Project,
  type ReviewAuthor,
  type ReviewComment,
  type ScopeViolation,
} from "@layerstage/core";
import { LocalRenderer } from "./renderer.ts";
import { writeAtomic, type ProjectStore } from "./store.ts";

export const REVIEWS_DIR = "reviews";
export const REVIEWS_FILE = "comments.json";

export class ReviewError extends Error {}

export interface NewComment {
  composition_id: string;
  tick: number;
  mark: ReviewMark;
  text: string;
  author: ReviewAuthor;
  /** Override the resolved targets (for example when the person picked a layer from the candidates). */
  targets?: string[];
  approval_required?: boolean;
}

/** One writer at a time per process; writes are atomic renames, so readers never see half a file. */
const queues = new Map<string, Promise<unknown>>();
function serialize<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = queues.get(key) ?? Promise.resolve();
  const next = prev.then(fn, fn);
  queues.set(key, next.catch(() => undefined));
  return next;
}

export class ReviewStore {
  constructor(readonly projectDir: string) {}

  get file(): string {
    return path.join(this.projectDir, REVIEWS_DIR, REVIEWS_FILE);
  }

  async read(): Promise<ReviewFile> {
    let raw: string;
    try {
      raw = await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { format: REVIEW_FORMAT, version: 1, comments: [] };
      throw error;
    }
    const parsed = ReviewFile.safeParse(JSON.parse(raw));
    if (!parsed.success) throw new ReviewError(`${this.file} is not a valid review file: ${parsed.error.issues[0]?.message}`);
    return parsed.data;
  }

  private async write(file: ReviewFile): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true });
    await writeAtomic(this.file, `${JSON.stringify(ReviewFile.parse(file), null, 2)}\n`);
  }

  private mutate<T>(fn: (file: ReviewFile) => T): Promise<T> {
    return serialize(this.file, async () => {
      const file = await this.read();
      const out = fn(file);
      await this.write(file);
      return out;
    });
  }

  async list(status?: ReviewComment["status"]): Promise<ReviewComment[]> {
    const { comments } = await this.read();
    return status ? comments.filter((c) => c.status === status) : comments;
  }

  async get(commentId: string): Promise<ReviewComment> {
    const c = (await this.read()).comments.find((x) => x.comment_id === commentId);
    if (!c) throw new ReviewError(`Unknown comment "${commentId}"`);
    return c;
  }

  /**
   * Adds a comment on the frame at `tick` (snapped to the frame the person saw)
   * and resolves the mark to layers. Returns the comment and the candidates,
   * so a UI can let the person pick another layer.
   */
  async add(project: Project, input: NewComment): Promise<{ comment: ReviewComment; candidates: MarkCandidate[] }> {
    const composition = findComposition(project, input.composition_id);
    if (!composition) throw new ReviewError(`Unknown composition "${input.composition_id}"`);
    const mark = ReviewMark.parse(input.mark);
    let tick = Math.max(0, Math.round(input.tick));
    if (composition.kind === "video") {
      tick = Math.min(snapToFrame(tick, composition.fps), composition.duration - ticksPerFrame(composition.fps));
      tick -= tick % ticksPerFrame(composition.fps);
    } else tick = 0;
    const candidates = resolveMarkTargets(project, composition.composition_id, tick, mark);
    const known = new Set(composition.nodes.map((n) => n.node_id));
    const targets = input.targets ? input.targets.filter((id) => known.has(id)).slice(0, 20) : pickTargets(candidates);
    const comment: ReviewComment = {
      comment_id: `c-${Date.now().toString(36)}-${randomBytes(3).toString("hex")}`,
      composition_id: composition.composition_id,
      tick,
      mark,
      text: input.text.trim(),
      author: input.author,
      created_at: new Date().toISOString(),
      base_revision: project.revision,
      targets,
      status: "open",
      ...(input.approval_required ? { approval_required: true } : {}),
    };
    await this.mutate((f) => f.comments.push(comment));
    return { comment, candidates };
  }

  async setStatus(commentId: string, status: ReviewComment["status"], resolution?: ReviewComment["resolution"]): Promise<ReviewComment> {
    return this.mutate((f) => {
      const c = f.comments.find((x) => x.comment_id === commentId);
      if (!c) throw new ReviewError(`Unknown comment "${commentId}"`);
      c.status = status;
      if (resolution) c.resolution = resolution;
      else delete c.resolution;
      if (status !== "open") delete c.proposal;
      return c;
    });
  }

  async saveProposal(commentId: string, proposal: NonNullable<ReviewComment["proposal"]>) {
    return this.mutate((file) => {
      const comment = file.comments.find((item) => item.comment_id === commentId);
      if (!comment || comment.status !== "open" || !comment.approval_required) throw new ReviewError("This review comment cannot accept a proposal.");
      comment.proposal = proposal;
      return comment;
    });
  }

  /** The agent-facing request for a comment, against the current project. */
  async request(project: Project, commentId: string): Promise<EditRequest> {
    return buildEditRequest(project, await this.get(commentId));
  }
}

export type ReviewApplyResult =
  | { ok: true; result: Extract<PatchResult, { ok: true }>; comment: ReviewComment; before: Project }
  | { ok: false; reason: "out_of_scope"; violations: ScopeViolation[] }
  | { ok: false; reason: "not_open"; status: ReviewComment["status"] }
  | { ok: false; reason: "no_change"; message: string }
  | { ok: false; reason: "patch_failed"; result: Exclude<PatchResult, { ok: true }> };

type ReviewInput = { comment_id: string; base_revision: number; ops: PatchOp[]; actor: string; summary?: string };

export function previewReviewPatch(project: Project, comment: ReviewComment, input: ReviewInput):
  { ok: true; result: Extract<PatchResult, { ok: true }> } | Extract<ReviewApplyResult, { ok: false }> {
  if (comment.status !== "open") return { ok: false, reason: "not_open", status: comment.status };
  const scope = { node_ids: comment.targets, variables: privateVariables(project, comment.targets) };
  const violations = checkPatchScope(input.ops, scope);
  if (violations.length) return { ok: false, reason: "out_of_scope", violations };
  const dry = applyPatch(project, { base_revision: input.base_revision, ops: input.ops });
  if (!dry.ok) return { ok: false, reason: "patch_failed", result: dry };
  if (!dry.diff.nodes.changed.length && !dry.diff.nodes.added.length && !dry.diff.nodes.removed.length && !dry.diff.variables.length) {
    return { ok: false, reason: "no_change", message: "The patch does not change the marked layers." };
  }
  return { ok: true, result: dry };
}

/**
 * Applies an agent's change for one comment: checks the scope, applies the
 * patch with the usual revision check, checks the diff once more against the
 * scope (defence in depth), and marks the comment resolved with the revision.
 */
export async function applyReviewPatch(
  store: ProjectStore,
  reviews: ReviewStore,
  input: ReviewInput,
): Promise<ReviewApplyResult> {
  const comment = await reviews.get(input.comment_id);
  const before = await store.reload();
  const checked = previewReviewPatch(before, comment, input);
  if (!checked.ok) return checked;
  const result = await store.apply({ base_revision: input.base_revision, ops: input.ops, actor: input.actor, message: `Comment ${comment.comment_id}: ${comment.text.slice(0, 120)}` });
  if (!result.ok) return { ok: false, reason: "patch_failed", result };
  const allowed = new Set(comment.targets);
  const stray = [...result.diff.nodes.added, ...result.diff.nodes.removed, ...result.diff.nodes.changed].filter((id) => !allowed.has(id));
  if (stray.length || result.diff.tokens.length) {
    // Cannot happen after checkPatchScope; if it ever does, put the project back.
    await store.apply({ ...result.inverse, actor: input.actor, message: `Reverted out-of-scope change for ${comment.comment_id}` });
    return { ok: false, reason: "out_of_scope", violations: stray.map((id) => ({ op_index: -1, op: "update_node", reason: `the patch changed "${id}"` })) };
  }
  const resolved = await reviews.setStatus(comment.comment_id, "resolved", {
    revision: result.revision,
    actor: input.actor.slice(0, 100),
    at: new Date().toISOString(),
    ...(input.summary ? { summary: input.summary.slice(0, 1000) } : {}),
    changed_nodes: [...result.diff.nodes.changed, ...result.diff.nodes.added].slice(0, 500),
  });
  return { ok: true, result, comment: resolved, before };
}

export interface PreservationReport {
  composition_id: string;
  frames_total: number;
  frames_checked: number;
  /** Frames whose pixels are identical once the target layers are hidden in both revisions. */
  frames_identical: number;
  first_difference_seconds?: number;
  /** Audio clips (music, effects, voice, video sound) are the same in both revisions. */
  audio_identical: boolean;
  /** Layers other than the targets are byte-identical in project.json. */
  other_layers_identical: boolean;
  targets: string[];
}

function hideNodes(project: Project, compositionId: string, ids: ReadonlySet<string>): Project {
  return {
    ...project,
    compositions: project.compositions.map((c) => (c.composition_id !== compositionId ? c : { ...c, nodes: c.nodes.filter((n) => !ids.has(n.node_id)) })) as Project["compositions"],
  };
}

/**
 * Renders the composition from both revisions with the target layers removed
 * and compares the pixels of every `step`-th frame. Identical frames mean the
 * revision changed nothing a viewer can see apart from the targets themselves.
 */
export async function verifyPreserved(projectDir: string, before: Project, after: Project, compositionId: string, targets: readonly string[], options: { step?: number; ffmpegPath?: string } = {}): Promise<PreservationReport> {
  const a = findComposition(before, compositionId);
  const b = findComposition(after, compositionId);
  if (!a || !b) throw new ReviewError(`Composition "${compositionId}" is missing in one of the revisions`);
  const ids = new Set(targets);
  const others = (p: Project) => JSON.stringify(findComposition(p, compositionId)!.nodes.filter((n) => !ids.has(n.node_id)));
  const sameSettings = JSON.stringify({ ...a, nodes: [] }) === JSON.stringify({ ...b, nodes: [] });
  const audio = (p: Project) => JSON.stringify(audioClips(p, compositionId).filter((c) => !ids.has(c.node_id)));
  const pa = hideNodes(before, compositionId, ids);
  const pb = hideNodes(after, compositionId, ids);
  const frames = a.kind === "video" ? frameCount(a.duration, a.fps) : 1;
  const tpf = a.kind === "video" ? ticksPerFrame(a.fps) : 1;
  // Default: at most 150 evenly spaced frames, so an agent's tool call returns quickly. Pass step 1 for every frame.
  const step = Math.max(1, options.step ?? Math.ceil(frames / 150));
  const ra = new LocalRenderer(projectDir, options.ffmpegPath);
  const rb = new LocalRenderer(projectDir, options.ffmpegPath);
  let checked = 0;
  let identical = 0;
  let first: number | undefined;
  try {
    await ra.prepare(pa);
    await rb.prepare(pb);
    for (let f = 0; f < frames; f += step) {
      const tick = a.kind === "video" ? f * tpf : 0;
      const x = Buffer.from((await ra.renderFrame(pa, compositionId, tick)).data());
      const y = (await rb.renderFrame(pb, compositionId, tick)).data();
      checked++;
      if (sameSettings && x.equals(y)) identical++;
      else if (first === undefined) first = tick / 705_600_000;
    }
  } finally {
    ra.dispose();
    rb.dispose();
  }
  return {
    composition_id: compositionId,
    frames_total: frames,
    frames_checked: checked,
    frames_identical: identical,
    ...(first !== undefined ? { first_difference_seconds: Math.round(first * 1000) / 1000 } : {}),
    audio_identical: audio(before) === audio(after),
    other_layers_identical: sameSettings && others(before) === others(after),
    targets: [...targets],
  };
}
