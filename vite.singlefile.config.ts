import { defineConfig, type Plugin } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import fs from 'node:fs';
import path from 'node:path';
import { baseViteConfig } from './vite.base';

function renameToSingleHtmlPlugin(): Plugin {
  return {
    name: 'sloth-specs-singlefile-rename',
    closeBundle() {
      const outDir = path.resolve(process.cwd(), 'dist-singlefile');
      const indexHtml = path.join(outDir, 'index.html');
      const targetHtml = path.join(outDir, 'sloth-specs.html');
      if (fs.existsSync(indexHtml)) {
        fs.renameSync(indexHtml, targetHtml);
      }
      // Remove any stray files copied from public/ or leftover chunks so only sloth-specs.html remains
      if (fs.existsSync(outDir)) {
        for (const entry of fs.readdirSync(outDir)) {
          if (entry !== 'sloth-specs.html') {
            fs.rmSync(path.join(outDir, entry), { recursive: true, force: true });
          }
        }
      }
    },
  };
}

export default defineConfig({
  ...baseViteConfig,
  base: './',
  publicDir: false,
  plugins: [
    ...(baseViteConfig.plugins ?? []),
    viteSingleFile({ removeViteModuleLoader: true }),
    renameToSingleHtmlPlugin(),
  ],
  define: {
    __BUILD_TARGET__: JSON.stringify('singlefile'),
  },
  build: {
    target: 'es2022',
    outDir: 'dist-singlefile',
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100000000,
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
