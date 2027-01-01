import { builtinModules } from 'node:module';
import { defineConfig } from 'vite';

const NODE_BUILTINS = [
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
];

export default defineConfig({
  publicDir: false,
  ssr: {
    noExternal: true,
    external: NODE_BUILTINS,
  },
  build: {
    ssr: 'src/cli/index.ts',
    target: 'node22',
    outDir: 'dist-cli',
    emptyOutDir: true,
    minify: false,
    rollupOptions: {
      external: NODE_BUILTINS,
      output: {
        format: 'es',
        entryFileNames: 'sloth-specs.mjs',
        banner: '#!/usr/bin/env node',
      },
    },
  },
});
