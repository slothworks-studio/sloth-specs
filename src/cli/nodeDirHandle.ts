import fs from 'node:fs/promises';
import path from 'node:path';
import type { DirHandleLike, FileHandleLike, WritableStreamLike } from '../store/folderSync';

function makeNotFoundError(target: string): Error {
  const err = new Error(`Not found: ${target}`);
  err.name = 'NotFoundError';
  return err;
}

function isEnoent(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === 'object' &&
      'code' in err &&
      (err as { code?: string }).code === 'ENOENT',
  );
}

function safeChildPath(baseDir: string, name: string): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, name);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(`${resolvedBase}${path.sep}`)
  ) {
    throw new Error(`Refusing to access path outside root directory: ${name}`);
  }
  return resolvedTarget;
}

function makeFileHandle(filePath: string, filename: string): FileHandleLike {
  return {
    kind: 'file',
    name: filename,
    async getFile() {
      let stat;
      try {
        stat = await fs.stat(filePath);
      } catch (err) {
        if (isEnoent(err)) throw makeNotFoundError(filePath);
        throw err;
      }
      const buf = await fs.readFile(filePath);
      const copy = new Uint8Array(buf);
      return {
        lastModified: Math.round(stat.mtimeMs),
        size: copy.byteLength,
        async text() {
          return new TextDecoder().decode(copy);
        },
        async arrayBuffer() {
          return copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength);
        },
      };
    },
    async createWritable(): Promise<WritableStreamLike> {
      const chunks: Uint8Array[] = [];
      return {
        async write(data) {
          if (typeof data === 'string') {
            chunks.push(new TextEncoder().encode(data));
          } else if (data instanceof Uint8Array) {
            chunks.push(data.slice());
          } else if (data instanceof ArrayBuffer) {
            chunks.push(new Uint8Array(data.slice(0)));
          } else if (typeof Blob !== 'undefined' && data instanceof Blob) {
            chunks.push(new Uint8Array(await data.arrayBuffer()));
          }
        },
        async close() {
          const total = chunks.reduce((sum, c) => sum + c.length, 0);
          const merged = new Uint8Array(total);
          let offset = 0;
          for (const c of chunks) {
            merged.set(c, offset);
            offset += c.length;
          }
          await fs.mkdir(path.dirname(filePath), { recursive: true });
          await fs.writeFile(filePath, merged);
        },
      };
    },
  };
}

/**
 * Node `fs/promises`-backed implementation of `DirHandleLike` so the CLI reuses
 * the exact same folderSync engine as the browser app.
 */
export function createNodeDirHandle(rootDir: string): DirHandleLike {
  const absRoot = path.resolve(rootDir);

  return {
    kind: 'directory',
    name: path.basename(absRoot),
    async getFileHandle(filename, opts) {
      const target = safeChildPath(absRoot, filename);
      try {
        const stat = await fs.stat(target);
        if (!stat.isFile()) throw makeNotFoundError(target);
      } catch (err) {
        if (isEnoent(err)) {
          if (!opts?.create) throw makeNotFoundError(target);
          await fs.mkdir(absRoot, { recursive: true });
          await fs.writeFile(target, new Uint8Array(0));
        } else {
          throw err;
        }
      }
      return makeFileHandle(target, filename);
    },
    async getDirectoryHandle(dirname, opts) {
      const target = safeChildPath(absRoot, dirname);
      try {
        const stat = await fs.stat(target);
        if (!stat.isDirectory()) throw makeNotFoundError(target);
      } catch (err) {
        if (isEnoent(err)) {
          if (!opts?.create) throw makeNotFoundError(target);
          await fs.mkdir(target, { recursive: true });
        } else {
          throw err;
        }
      }
      return createNodeDirHandle(target);
    },
    async removeEntry(entryName, opts) {
      const target = safeChildPath(absRoot, entryName);
      try {
        await fs.rm(target, { recursive: opts?.recursive === true, force: false });
      } catch (err) {
        if (isEnoent(err)) throw makeNotFoundError(target);
        throw err;
      }
    },
    async *entries() {
      let dirents;
      try {
        dirents = await fs.readdir(absRoot, { withFileTypes: true });
      } catch (err) {
        if (isEnoent(err)) return;
        throw err;
      }
      for (const entry of dirents) {
        const childPath = path.join(absRoot, entry.name);
        if (entry.isDirectory()) {
          yield [entry.name, createNodeDirHandle(childPath)];
        } else if (entry.isFile()) {
          yield [entry.name, makeFileHandle(childPath, entry.name)];
        }
      }
    },
  };
}
