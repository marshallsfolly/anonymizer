/**
 * Output files live in the origin-private file system (OPFS): disk-backed,
 * invisible to other sites, and written through a synchronous access handle
 * from the worker, so a long recording streams to disk instead of filling
 * memory. Nothing here ever holds the original media.
 */
const DIR = 'outputs';

async function outputDir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(DIR, { create: true });
}

/** Remove outputs left by earlier visits. */
export async function clearOutputs(): Promise<void> {
  try {
    const root = await navigator.storage.getDirectory();
    await root.removeEntry(DIR, { recursive: true });
  } catch {
    /* nothing to clear */
  }
}

export interface OutputFile {
  name: string;
  /** Write-at-position stream, the shape Mediabunny's StreamTarget expects. */
  stream: WritableStream<{ type: 'write'; data: Uint8Array; position: number }>;
  /** Resolves to the finished file (disk-backed) once the stream has closed. */
  file(): Promise<File>;
  discard(): Promise<void>;
}

export async function createOutput(name: string): Promise<OutputFile> {
  const dir = await outputDir();
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const stored = `${id}-${name}`;
  const fh = await dir.getFileHandle(stored, { create: true });
  const access = await fh.createSyncAccessHandle();
  let closed = false;
  const stream = new WritableStream<{ type: 'write'; data: Uint8Array; position: number }>({
    write(chunk) {
      access.write(chunk.data, { at: chunk.position });
    },
    close() {
      access.flush();
      access.close();
      closed = true;
    },
    abort() {
      try {
        access.close();
      } catch {
        /* already closed */
      }
      closed = true;
    },
  });
  return {
    name,
    stream,
    async file() {
      if (!closed) throw new Error('Output is still being written');
      const f = await fh.getFile();
      return new File([f], name, { type: f.type });
    },
    async discard() {
      try {
        if (!closed) access.close();
      } catch {
        /* ignore */
      }
      await dir.removeEntry(stored).catch(() => undefined);
    },
  };
}

/** Write a finished blob (a photo) to OPFS and return the disk-backed file. */
export async function storeBlob(name: string, blob: Blob): Promise<File> {
  const out = await createOutput(name);
  const w = out.stream.getWriter();
  await w.write({ type: 'write', data: new Uint8Array(await blob.arrayBuffer()), position: 0 });
  await w.close();
  return out.file();
}

/** Free space check before a long job; null when the browser cannot say. */
export async function freeBytes(): Promise<number | null> {
  try {
    const e = await navigator.storage.estimate();
    if (e.quota == null || e.usage == null) return null;
    return e.quota - e.usage;
  } catch {
    return null;
  }
}
