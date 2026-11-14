/**
 * OpenAI-compatible API connections the person adds in Settings →
 * Connections. Stored in the app's user data folder. API keys are encrypted
 * with the operating system's key store (Electron safeStorage: DPAPI on
 * Windows, Keychain on macOS, the Secret Service on Linux) and never sent to
 * the editor window.
 */
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { safeStorage } from "electron";
import type { ApiProviderInfo } from "@layerstage/agents/types";
import { listModels, normalizeBaseUrl } from "@layerstage/agents";
import type { ProviderCheck, ProviderInput } from "../shared/api.ts";

interface Stored {
  id: string;
  name: string;
  base_url: string;
  model: string;
  vision: boolean;
  /** Base64 of the encrypted key. */
  key?: string;
}

const MAX_PROVIDERS = 20;

export class ProviderStore {
  private readonly file: string;
  /** Keys kept only for this session when the OS key store is unavailable (some Linux setups). */
  private readonly sessionKeys = new Map<string, string>();

  constructor(userData: string) {
    this.file = path.join(userData, "providers.json");
  }

  private async read(): Promise<Stored[]> {
    try {
      const parsed = JSON.parse(await readFile(this.file, "utf8")) as unknown;
      return Array.isArray(parsed) ? (parsed as Stored[]).filter((p) => typeof p?.id === "string" && typeof p.base_url === "string") : [];
    } catch {
      return [];
    }
  }

  private async write(list: Stored[]) {
    await mkdir(path.dirname(this.file), { recursive: true });
    await writeFile(this.file, JSON.stringify(list, null, 2), { mode: 0o600 });
  }

  private info(p: Stored): ApiProviderInfo {
    return { id: p.id, name: p.name, base_url: p.base_url, model: p.model, vision: p.vision, has_key: Boolean(p.key) || this.sessionKeys.has(p.id) };
  }

  async list(): Promise<ApiProviderInfo[]> {
    return (await this.read()).map((p) => this.info(p));
  }

  async get(id: string): Promise<(ApiProviderInfo & { api_key?: string }) | undefined> {
    const p = (await this.read()).find((x) => x.id === id);
    if (!p) return undefined;
    const key = this.sessionKeys.get(id) ?? (p.key ? safeStorage.decryptString(Buffer.from(p.key, "base64")) : undefined);
    return { ...this.info(p), ...(key ? { api_key: key } : {}) };
  }

  /** Adds or updates a connection. `api_key` undefined keeps the saved key; "" removes it. */
  async save(input: ProviderInput): Promise<ApiProviderInfo> {
    const name = String(input.name ?? "").trim().slice(0, 40) || "API";
    const base_url = normalizeBaseUrl(String(input.base_url ?? ""));
    const model = String(input.model ?? "").trim().slice(0, 120);
    if (!model) throw new Error("Choose a model");
    const list = await this.read();
    const existing = input.id ? list.find((p) => p.id === input.id) : undefined;
    if (!existing && list.length >= MAX_PROVIDERS) throw new Error(`At most ${MAX_PROVIDERS} connections`);
    const id = existing?.id ?? (name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "api") + "-" + randomBytes(3).toString("hex");
    const next: Stored = { id, name, base_url, model, vision: Boolean(input.vision), ...(existing?.key ? { key: existing.key } : {}) };
    if (typeof input.api_key === "string") {
      const key = input.api_key.trim();
      delete next.key;
      this.sessionKeys.delete(id);
      if (key) {
        if (safeStorage.isEncryptionAvailable()) next.key = safeStorage.encryptString(key).toString("base64");
        else this.sessionKeys.set(id, key);
      }
    }
    await this.write(existing ? list.map((p) => (p.id === id ? next : p)) : [...list, next]);
    return this.info(next);
  }

  async remove(id: string) {
    this.sessionKeys.delete(id);
    await this.write((await this.read()).filter((p) => p.id !== id));
  }

  /** Lists models for a base URL. Uses the typed key, or the saved key of an existing connection. */
  async check(input: ProviderCheck): Promise<{ base_url: string; models: string[] }> {
    const saved = input.id ? await this.get(input.id) : undefined;
    const api_key = typeof input.api_key === "string" && input.api_key.trim() ? input.api_key.trim() : saved?.api_key;
    return listModels({ base_url: String(input.base_url ?? ""), ...(api_key ? { api_key } : {}) });
  }

  /** True when keys are kept only until LayerStage closes. */
  get keysAreTemporary(): boolean {
    return !safeStorage.isEncryptionAvailable();
  }
}
