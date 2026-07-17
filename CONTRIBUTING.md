# Contributing

Thanks for your interest in improving `stl-metrics`!

## Getting started

1. Fork and clone the repository.
2. Install dependencies:
   ```bash
   npm install
   ```

## Development workflow

- **Build** (dual ESM + CJS via tsup): `npm run build`
- **Test** (Vitest): `npm test` (watch mode: `npm run test:watch`)
- **Coverage**: `npm run coverage`
- **Typecheck**: `npm run typecheck`
- **Lint** (ESLint): `npm run lint` (autofix: `npm run lint:fix`)
- **Format** (Prettier): `npm run format` (check: `npm run format:check`)

A Husky pre-commit hook runs lint-staged, the typecheck, and the test suite.
Commit messages are validated against
[Conventional Commits](https://www.conventionalcommits.org/) via commitlint.

## Architecture notes

- `src/core.ts` holds the entire pure `computeMetrics` pipeline (format detection, parsing,
  geometry, watertight analysis). It must stay **hermetic**: it references nothing from module
  scope, because it is serialized with `Function.prototype.toString` and re-instantiated inside
  a Web Worker / `worker_threads` worker. That single source of truth keeps the inline and
  worker paths from drifting. See `src/worker/run-in-worker.ts`.
- `src/input.ts` normalizes every supported input to an `ArrayBuffer`; Node-only branches sit
  behind opaque dynamic imports so browser bundlers never trace into `node:` built-ins.

## Submitting changes

1. Create a feature branch.
2. Make your change with tests where appropriate.
3. Push and open a pull request against `main`. CI runs lint, format check, typecheck,
   coverage, and build on Node 18, 20 and 22.

## Releases

Releases are cut from the `release` branch. A maintainer runs:

```bash
npm run release          # patch bump (0.1.0 -> 0.1.1)
npm run release:minor    # minor bump (0.1.0 -> 0.2.0)
npm run release:major    # major bump (0.1.0 -> 1.0.0)
```

The script rebases `main`, runs the quality gates, bumps the version, commits and tags it,
pushes `main`, and fast-forwards the `release` branch. The push to `release` triggers the
"Publish to NPM" GitHub Actions workflow, which tests, builds, and publishes to npm with
provenance (using the `NPM_TOKEN` repository secret).
