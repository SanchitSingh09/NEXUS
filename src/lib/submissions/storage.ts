import fs from "node:fs/promises";
import path from "node:path";

export interface StorageProvider {
  putObject(storageKey: string, data: Buffer): Promise<void>;
  getObject(storageKey: string): Promise<Buffer>;
  deleteObject(storageKey: string): Promise<void>;
  exists(storageKey: string): Promise<boolean>;
}

export class LocalStorageProvider implements StorageProvider {
  private readonly rootDir: string;

  constructor(rootDir?: string) {
    this.rootDir = path.resolve(
      rootDir || process.env.SUBMISSION_STORAGE_DIR || path.join(process.cwd(), ".nexus_storage", "submissions")
    );
  }

  private resolveSafePath(storageKey: string): string {
    const cleanKey = storageKey.replace(/^\/+/, "");
    if (!cleanKey || cleanKey.includes("..") || path.isAbsolute(cleanKey)) {
      throw new Error("Invalid storage key");
    }
    const target = path.resolve(this.rootDir, cleanKey);
    if (!target.startsWith(this.rootDir + path.sep)) {
      throw new Error("Path traversal detected");
    }
    return target;
  }

  async putObject(storageKey: string, data: Buffer): Promise<void> {
    const target = this.resolveSafePath(storageKey);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, data, { mode: 0o600 });
  }

  async getObject(storageKey: string): Promise<Buffer> {
    const target = this.resolveSafePath(storageKey);
    return fs.readFile(target);
  }

  async deleteObject(storageKey: string): Promise<void> {
    const target = this.resolveSafePath(storageKey);
    await fs.unlink(target).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== "ENOENT") throw err;
    });
  }

  async exists(storageKey: string): Promise<boolean> {
    const target = this.resolveSafePath(storageKey);
    try {
      await fs.access(target);
      return true;
    } catch {
      return false;
    }
  }
}

let defaultProvider: StorageProvider | null = null;

export function getStorageProvider(): StorageProvider {
  if (!defaultProvider) {
    defaultProvider = new LocalStorageProvider();
  }
  return defaultProvider;
}
