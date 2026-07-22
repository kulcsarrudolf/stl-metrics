/**
 * Deterministic STL fixtures generated in code so the expected metrics are known
 * exactly (a unit cube: volume 1, area 6, size [1,1,1], watertight).
 */

export type Triangle = [
  [number, number, number],
  [number, number, number],
  [number, number, number],
];

// Six faces of the unit cube [0,1]^3, each as four corners in outward-CCW order.
const CUBE_FACES: [number, number, number][][] = [
  // +X
  [
    [1, 0, 0],
    [1, 1, 0],
    [1, 1, 1],
    [1, 0, 1],
  ],
  // -X
  [
    [0, 0, 0],
    [0, 0, 1],
    [0, 1, 1],
    [0, 1, 0],
  ],
  // +Y
  [
    [0, 1, 0],
    [0, 1, 1],
    [1, 1, 1],
    [1, 1, 0],
  ],
  // -Y
  [
    [0, 0, 0],
    [1, 0, 0],
    [1, 0, 1],
    [0, 0, 1],
  ],
  // +Z
  [
    [0, 0, 1],
    [1, 0, 1],
    [1, 1, 1],
    [0, 1, 1],
  ],
  // -Z
  [
    [0, 0, 0],
    [0, 1, 0],
    [1, 1, 0],
    [1, 0, 0],
  ],
];

function facesToTriangles(faces: [number, number, number][][]): Triangle[] {
  const tris: Triangle[] = [];
  for (const [a, b, c, d] of faces) {
    tris.push([a, b, c]);
    tris.push([a, c, d]);
  }
  return tris;
}

/** A closed, watertight unit cube (12 triangles). */
export const unitCubeTriangles: Triangle[] = facesToTriangles(CUBE_FACES);

/** The unit cube with its +Z face removed: an open (non-watertight) mesh. */
export const openCubeTriangles: Triangle[] = facesToTriangles(CUBE_FACES.filter((_, i) => i !== 4));

/**
 * Three triangles fanned around the shared edge (0,0,0)-(1,0,0): that edge is used by three
 * faces, making it non-manifold. Every other edge is a boundary edge.
 */
export const nonManifoldTriangles: Triangle[] = [
  [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 0, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, 0],
    [1, 0, 0],
    [0, -1, 0],
  ],
];

/** Serialize triangles as ASCII STL. */
export function asciiStl(triangles: Triangle[], name = 'test'): Uint8Array {
  let s = `solid ${name}\n`;
  for (const [a, b, c] of triangles) {
    s += '  facet normal 0 0 0\n    outer loop\n';
    for (const v of [a, b, c]) s += `      vertex ${v[0]} ${v[1]} ${v[2]}\n`;
    s += '    endloop\n  endfacet\n';
  }
  s += `endsolid ${name}\n`;
  return new TextEncoder().encode(s);
}

/**
 * Serialize triangles as binary STL.
 *
 * @param headerText Optional 80-byte header contents. Pass a string beginning
 *   with "solid" to reproduce the case that fools naive ASCII detection.
 */
export function binaryStl(triangles: Triangle[], headerText = ''): ArrayBuffer {
  const count = triangles.length;
  const buffer = new ArrayBuffer(84 + count * 50);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const header = new TextEncoder().encode(headerText.slice(0, 80));
  bytes.set(header, 0);

  view.setUint32(80, count, true);
  let off = 84;
  for (const [a, b, c] of triangles) {
    // facet normal (unused by the parser)
    view.setFloat32(off, 0, true);
    view.setFloat32(off + 4, 0, true);
    view.setFloat32(off + 8, 0, true);
    off += 12;
    for (const v of [a, b, c]) {
      view.setFloat32(off, v[0], true);
      view.setFloat32(off + 4, v[1], true);
      view.setFloat32(off + 8, v[2], true);
      off += 12;
    }
    view.setUint16(off, 0, true);
    off += 2;
  }
  return buffer;
}

/** Icosphere-ish: a regular octahedron scaled to radius r, watertight. */
export function octahedron(r = 1): Triangle[] {
  const px: [number, number, number] = [r, 0, 0];
  const nx: [number, number, number] = [-r, 0, 0];
  const py: [number, number, number] = [0, r, 0];
  const ny: [number, number, number] = [0, -r, 0];
  const pz: [number, number, number] = [0, 0, r];
  const nz: [number, number, number] = [0, 0, -r];
  // Outward-wound faces.
  return [
    [px, py, pz],
    [py, nx, pz],
    [nx, ny, pz],
    [ny, px, pz],
    [py, px, nz],
    [nx, py, nz],
    [ny, nx, nz],
    [px, ny, nz],
  ];
}
