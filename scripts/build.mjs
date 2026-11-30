import fs from 'node:fs/promises';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC_DIR = path.join(ROOT, 'src');
const DIST_DIR = path.join(ROOT, 'dist');

/**
 * Rewrite relative ".ts" specifiers in static import/export, side-effect import,
 * and dynamic import() statements to ".js" for browser ESM output.
 */
function rewriteTsSpecifiers(code) {
  return code
    .replace(
      /(^[ \t]*(?:import|export)\b[\s\S]*?\bfrom\s*['"])(\.\.?\/[^'"\n]+)\.ts(['"])/gm,
      '$1$2.js$3'
    )
    .replace(/(^[ \t]*import\s*['"])(\.\.?\/[^'"\n]+)\.ts(['"])/gm, '$1$2.js$3')
    .replace(/(\bimport\s*\(\s*['"])(\.\.?\/[^'"\n]+)\.ts(['"]\s*\))/g, '$1$2.js$3');
}

const LEFTOVER_TS_IMPORT_RE =
  /(?:^[ \t]*(?:import|export)\b[^\n]*['"]\.\.?\/[^'"\n]+\.ts['"]|\bimport\s*\(\s*['"]\.\.?\/[^'"\n]+\.ts['"]\s*\))/m;

async function copyOrCompile(srcDir, distDir) {
  await fs.mkdir(distDir, { recursive: true });
  const entries = await fs.readdir(srcDir, { withFileTypes: true });
  let count = 0;

  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const distPath = path.join(distDir, entry.name);

    if (entry.isDirectory()) {
      count += await copyOrCompile(srcPath, distPath);
      continue;
    }

    if (entry.name.endsWith('.ts')) {
      const tsSource = await fs.readFile(srcPath, 'utf8');
      const stripped = stripTypeScriptTypes(tsSource, { mode: 'strip' });
      const jsOutput = rewriteTsSpecifiers(stripped);
      if (LEFTOVER_TS_IMPORT_RE.test(jsOutput)) {
        throw new Error(`Unrewritten relative .ts import remained in ${srcPath}`);
      }
      // Skip emitting pure type-only modules that strip down to empty whitespace (e.g. core/types.ts).
      if (jsOutput.trim().length === 0) {
        continue;
      }
      const outPath = distPath.slice(0, -3) + '.js';
      await fs.writeFile(outPath, jsOutput, 'utf8');
      count += 1;
    } else {
      await fs.copyFile(srcPath, distPath);
      count += 1;
    }
  }

  return count;
}

async function main() {
  await fs.rm(DIST_DIR, { recursive: true, force: true });
  const fileCount = await copyOrCompile(SRC_DIR, DIST_DIR);
  console.log(`Built ${fileCount} files into dist/`);
}

main().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});
