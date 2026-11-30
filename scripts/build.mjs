import fs from 'node:fs/promises';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');
const DIST_DIR = path.join(ROOT, 'dist');

/**
 * Rewrite relative ".ts" import/export specifiers to ".js" for browser ESM output.
 */
function rewriteTsSpecifiers(code) {
  return code.replace(
    /(\b(?:import|export)\b[^'"]*?\bfrom\s*['"])(\.\.?\/[^'"]+)\.ts(['"])/g,
    '$1$2.js$3'
  );
}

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
