import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ROOT, TARGETS } from './build.mjs';
import { readPortableZIP } from '../src/portable-zip.js';
import { excludedSourcePath } from './package-source.mjs';

const run = promisify(execFile);
const { version } = JSON.parse(await readFile(join(ROOT, 'package.json'), 'utf8'));
const archive = process.argv[2] || join(ROOT, 'dist/packages', `bootcat-source-${version}.zip`);
const temporary = await mkdtemp(join(tmpdir(), 'bootcat-source-rebuild-'));
async function files(root, prefix = '') {
  const result = [];
  for (const entry of await readdir(join(root, prefix), { withFileTypes: true })) {
    const name = prefix + entry.name;
    if (entry.isDirectory()) result.push(...(await files(root, name + '/')));
    else result.push(name);
  }
  return result.sort();
}
try {
  const entries = await readPortableZIP(new Blob([await readFile(archive)]));
  for (const [name, blob] of entries) {
    if (excludedSourcePath(name)) throw new Error(`Local-only file in source archive: ${name}`);
    const path = join(temporary, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
  }
  console.log('Rebuilding the reviewer source archive in a clean temporary directory…');
  await run('npm', ['ci', '--ignore-scripts'], { cwd: temporary, maxBuffer: 16 * 1024 * 1024 });
  await run(process.execPath, ['scripts/build.mjs', 'all'], {
    cwd: temporary,
    maxBuffer: 16 * 1024 * 1024,
  });
  for (const target of TARGETS) {
    const expected = join(ROOT, 'dist', target),
      actual = join(temporary, 'dist', target);
    const names = await files(expected),
      rebuilt = await files(actual);
    if (JSON.stringify(names) !== JSON.stringify(rebuilt))
      throw new Error(`Rebuilt ${target} file list differs`);
    for (const name of names) {
      const [a, b] = await Promise.all([
        readFile(join(expected, name)),
        readFile(join(actual, name)),
      ]);
      if (!a.equals(b)) throw new Error(`Rebuilt ${target}/${name} differs`);
    }
    console.log(`Verified clean-source ${target} rebuild: ${names.length} identical files.`);
  }
} catch (error) {
  if (error.stdout) console.error(error.stdout);
  if (error.stderr) console.error(error.stderr);
  throw error;
} finally {
  await rm(temporary, { recursive: true, force: true });
}
