import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');
const TMP_DIR = path.join(ROOT, 'tmp');

async function main() {
  const pkg = JSON.parse(await fs.readFile(path.join(ROOT, 'package.json'), 'utf8'));
  const manifest = JSON.parse(await fs.readFile(path.join(ROOT, 'src', 'manifest.json'), 'utf8'));
  if (pkg.version !== manifest.version) {
    throw new Error(`Version mismatch: package.json (${pkg.version}) !== src/manifest.json (${manifest.version})`);
  }

  // Ensure dist/ is freshly built before packaging.
  execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build.mjs')], {
    cwd: ROOT,
    stdio: 'inherit',
  });

  // Fixed inner directory name lets users overwrite an existing unpacked install in place
  // without changing the Edge extension path or HKCU Native Messaging host path.
  const bundleDirName = pkg.name;
  const stageRoot = path.join(TMP_DIR, 'release-stage');
  const bundleDir = path.join(stageRoot, bundleDirName);
  const zipPath = path.join(TMP_DIR, `${pkg.name}-v${pkg.version}-win-edge.zip`);

  await fs.rm(stageRoot, { recursive: true, force: true });
  await fs.rm(zipPath, { force: true });
  await fs.mkdir(bundleDir, { recursive: true });

  // Copy dist/ excluding machine-local dist/native/ binaries and host manifest.
  const distNativeDir = path.join(ROOT, 'dist', 'native');
  await fs.cp(path.join(ROOT, 'dist'), path.join(bundleDir, 'dist'), {
    recursive: true,
    filter: (src) => src !== distNativeDir && !src.startsWith(distNativeDir + path.sep),
  });

  // Preserve relative paths expected by install-native-host.ps1 and uninstall-native-host.ps1.
  const extraFiles = [
    'README.md',
    'LICENSE',
    path.join('scripts', 'install-native-host.ps1'),
    path.join('scripts', 'uninstall-native-host.ps1'),
    path.join('src', 'native', 'lyrics-overlay.cs'),
  ];
  for (const rel of extraFiles) {
    const dest = path.join(bundleDir, rel);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(path.join(ROOT, rel), dest);
  }

  try {
    execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        '$ProgressPreference = "SilentlyContinue"; Compress-Archive -LiteralPath $env:LALA_STAGE_BUNDLE -DestinationPath $env:LALA_ZIP_PATH -CompressionLevel Optimal',
      ],
      {
        cwd: ROOT,
        stdio: 'inherit',
        env: { ...process.env, LALA_STAGE_BUNDLE: bundleDir, LALA_ZIP_PATH: zipPath },
      }
    );
  } finally {
    await fs.rm(stageRoot, { recursive: true, force: true });
  }

  const stat = await fs.stat(zipPath);
  console.log(`Packaged ${path.relative(ROOT, zipPath)} (${(stat.size / 1024).toFixed(1)} KB)`);
}

main().catch((err) => {
  console.error('Package failed:', err);
  process.exit(1);
});
