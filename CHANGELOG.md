# stl-metrics

## Unreleased

- Performance: the watertight / manifold analysis is substantially faster on large meshes.
  Vertex deduplication now uses an open-addressing hash table in a typed array and edge
  counting uses a sort over packed integer keys, replacing the previous string-keyed maps. On a
  600k-triangle mesh the full `parseStl` drops from ~590 ms to ~70 ms (about 8x) with
  byte-identical results. ASCII parsing scans for `vertex` lines directly instead of tokenizing
  the whole file.
- Added an in-repo benchmark: `npm run bench [triangleCount] [iterations]`.
- Documented `{ watertight: false }` (and `{ centerOfMass: false }`) as the fast path for
  callers that only need geometry.

## 0.1.0

Initial release.

- `parseStl(input, options?)`: async, universal STL parser that runs the same in the browser
  and Node. Accepts `ArrayBuffer`, `TypedArray`/`Buffer`, `Blob`/`File`, streams, or (in Node)
  a filesystem path.
- Metrics: enclosed `volume` (signed-tetrahedron sum), surface `area`, `boundingBox`,
  solid `centerOfMass`, `triangleCount`, and `isWatertight` with a `warnings[]` list for
  non-manifold, open, or degenerate geometry.
- Robust binary/ASCII detection via the triangle-count size formula, which correctly handles
  binary files whose payload begins with the ASCII token `solid`.
- Optional off-main-thread execution with `{ worker: true }`: a Blob-URL `Worker` in browsers
  and `worker_threads` in Node, delivered with no bundler configuration.
- Unit-agnostic geometry with an opt-in `weight` (grams) when `density` and `unitScale` are
  supplied, plus a standalone `computeWeight` helper.
- Zero runtime dependencies. Dual ESM + CJS build with type declarations.
