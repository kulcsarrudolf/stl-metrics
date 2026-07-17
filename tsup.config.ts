import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  treeshake: true,
  target: 'es2020',
  // Environment-neutral output: no Node or DOM assumptions baked in.
  platform: 'neutral',
  // Keep Node built-ins external; they are only reached behind runtime guards.
  external: [/^node:/],
});
