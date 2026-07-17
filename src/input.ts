/** Anything {@link parseStl} can read STL bytes from. */
export type StlInput =
  | ArrayBuffer
  | ArrayBufferView
  | Blob
  | ReadableStream<Uint8Array>
  | AsyncIterable<Uint8Array>
  | string;

/** Copy a view's bytes into a standalone, tightly-sized ArrayBuffer. */
function viewToArrayBuffer(view: ArrayBufferView): ArrayBuffer {
  const src = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  const out = new Uint8Array(src.byteLength);
  out.set(src);
  return out.buffer;
}

function concatChunks(chunks: Uint8Array[]): ArrayBuffer {
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out.buffer;
}

async function drainWebStream(stream: ReadableStream<Uint8Array>): Promise<ArrayBuffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return concatChunks(chunks);
}

async function drainAsyncIterable(iter: AsyncIterable<Uint8Array>): Promise<ArrayBuffer> {
  const chunks: Uint8Array[] = [];
  for await (const chunk of iter) {
    chunks.push(chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk as ArrayBufferLike));
  }
  return concatChunks(chunks);
}

/**
 * Normalize any supported input into an `ArrayBuffer`.
 *
 * Node-only branches (filesystem path) are reached only when the value is a
 * string and use a dynamic `import('node:fs/promises')`. Browser bundlers do not
 * trace into the `node:` prefix, so `fs` never enters a browser bundle.
 */
export async function toArrayBuffer(input: StlInput): Promise<ArrayBuffer> {
  if (input instanceof ArrayBuffer) return input;

  if (ArrayBuffer.isView(input)) return viewToArrayBuffer(input);

  // Blob / File (both expose arrayBuffer()).
  if (typeof Blob !== 'undefined' && input instanceof Blob) {
    return input.arrayBuffer();
  }

  // Node filesystem path. The specifier is a variable so browser bundlers never
  // trace into `fs`; this branch is only reachable in Node anyway.
  if (typeof input === 'string') {
    const specifier = 'node:fs/promises';
    const { readFile } = (await import(
      /* @vite-ignore */ specifier
    )) as typeof import('node:fs/promises');
    return viewToArrayBuffer(await readFile(input));
  }

  // Web ReadableStream.
  if (typeof ReadableStream !== 'undefined' && input instanceof ReadableStream) {
    return drainWebStream(input);
  }

  // Node Readable / any async iterable of chunks.
  if (
    input != null &&
    typeof (input as AsyncIterable<Uint8Array>)[Symbol.asyncIterator] === 'function'
  ) {
    return drainAsyncIterable(input as AsyncIterable<Uint8Array>);
  }

  throw new TypeError(
    'Unsupported STL input: expected ArrayBuffer, TypedArray, Blob/File, stream, or file path',
  );
}
