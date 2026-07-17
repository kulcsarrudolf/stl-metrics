import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseStl } from '../src';
import { binaryStl, unitCubeTriangles } from './fixtures';

const cube = () => binaryStl(unitCubeTriangles);

describe('universal input', () => {
  it('accepts an ArrayBuffer', async () => {
    const m = await parseStl(cube());
    expect(m.volume).toBeCloseTo(1, 6);
  });

  it('accepts a Uint8Array view', async () => {
    const m = await parseStl(new Uint8Array(cube()));
    expect(m.volume).toBeCloseTo(1, 6);
  });

  it('accepts a Node Buffer', async () => {
    const m = await parseStl(Buffer.from(new Uint8Array(cube())));
    expect(m.volume).toBeCloseTo(1, 6);
  });

  it('accepts an offset TypedArray view', async () => {
    const buf = cube();
    const padded = new Uint8Array(buf.byteLength + 8);
    padded.set(new Uint8Array(buf), 8);
    const view = padded.subarray(8);
    const m = await parseStl(view);
    expect(m.volume).toBeCloseTo(1, 6);
  });

  it('accepts a Blob', async () => {
    const m = await parseStl(new Blob([cube()]));
    expect(m.volume).toBeCloseTo(1, 6);
  });

  it('accepts a filesystem path (Node)', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'stl-metrics-'));
    const path = join(dir, 'cube.stl');
    await writeFile(path, Buffer.from(new Uint8Array(cube())));
    const m = await parseStl(path);
    expect(m.volume).toBeCloseTo(1, 6);
  });
});
