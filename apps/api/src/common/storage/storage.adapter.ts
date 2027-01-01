import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Global, Injectable, Module } from '@nestjs/common';
import { getEnv } from '../../config/env';

export interface StorageAdapter {
  save(projectId: string, content: Buffer): Promise<string>;
  read(storageKey: string): Promise<Buffer>;
  delete(storageKey: string): Promise<void>;
}

/**
 * Stores uploaded documents outside the web root using UUID storage keys (never user filenames).
 * Defends strictly against path traversal.
 */
@Injectable()
export class LocalStorageAdapter implements StorageAdapter {
  private readonly rootDir: string;

  constructor() {
    this.rootDir = resolve(getEnv().STORAGE_LOCAL_PATH);
  }

  async save(projectId: string, content: Buffer): Promise<string> {
    const safeProject = projectId.replace(/[^a-zA-Z0-9_-]/g, '');
    const key = join(safeProject, `${randomUUID()}.bin`);
    const fullPath = this.resolveSafe(key);
    await mkdir(dirname(fullPath), { recursive: true });
    await writeFile(fullPath, content);
    return key.replace(/\\/g, '/');
  }

  async read(storageKey: string): Promise<Buffer> {
    return readFile(this.resolveSafe(storageKey));
  }

  async delete(storageKey: string): Promise<void> {
    try {
      await unlink(this.resolveSafe(storageKey));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
  }

  private resolveSafe(storageKey: string): string {
    const fullPath = resolve(this.rootDir, storageKey);
    if (!fullPath.startsWith(`${this.rootDir}${sep}`)) {
      throw new Error('Invalid storage key path.');
    }
    return fullPath;
  }
}

export const STORAGE_ADAPTER = 'STORAGE_ADAPTER';

@Global()
@Module({
  providers: [{ provide: STORAGE_ADAPTER, useClass: LocalStorageAdapter }],
  exports: [STORAGE_ADAPTER],
})
export class StorageModule {}
