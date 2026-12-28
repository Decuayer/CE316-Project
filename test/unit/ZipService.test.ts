import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import AdmZip from 'adm-zip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZipService } from '../../electron/services/ZipService';

let root: string;
let zips: string;
let submissions: string;
const service = new ZipService();

/** Writes a ZIP; names are set after adding, because adm-zip cleans them in addFile. */
async function writeZip(fileName: string, files: Record<string, string>): Promise<string> {
  const zip = new AdmZip();
  Object.values(files).forEach((content, i) => zip.addFile(`f${i}`, Buffer.from(content)));
  const entries = zip.getEntries();
  Object.keys(files).forEach((name, i) => {
    entries.find((e) => e.entryName === `f${i}`)!.entryName = name;
  });
  const zipPath = path.join(zips, fileName);
  await fs.writeFile(zipPath, zip.toBuffer());
  return zipPath;
}

/** Lists all files below the test root, except the ZIP files. */
async function writtenFiles(): Promise<string[]> {
  const all = await fs.readdir(root, { recursive: true, withFileTypes: true });
  return all
    .filter((e) => e.isFile() && !e.name.endsWith('.zip'))
    .map((e) => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join('/'))
    .sort();
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'iae-zip-'));
  zips = path.join(root, 'zips');
  submissions = path.join(root, 'project', 'submissions');
  await fs.mkdir(zips);
  await fs.mkdir(submissions, { recursive: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

describe('valid archives', () => {
  it('extracts files at the top level, including subfolders', async () => {
    const zip = await writeZip('s1.zip', { 'main.c': 'main', 'lib/helper.h': 'helper' });
    await service.extractZip(zip, path.join(submissions, 's1'));
    expect(await writtenFiles()).toEqual([
      'project/submissions/s1/lib/helper.h',
      'project/submissions/s1/main.c',
    ]);
    expect(await fs.readFile(path.join(submissions, 's1', 'main.c'), 'utf-8')).toBe('main');
  });

  it('removes a single top-level folder', async () => {
    const zip = await writeZip('s1.zip', { 's1/main.c': 'main', 's1/lib/helper.h': 'helper' });
    await service.extractZip(zip, path.join(submissions, 's1'));
    expect(await writtenFiles()).toEqual([
      'project/submissions/s1/lib/helper.h',
      'project/submissions/s1/main.c',
    ]);
  });

  it('extracts an archive with a single file', async () => {
    const zip = await writeZip('s1.zip', { 'main.c': 'main' });
    await service.extractZip(zip, path.join(submissions, 's1'));
    expect(await writtenFiles()).toEqual(['project/submissions/s1/main.c']);
  });

  it('accepts names that contain dots', async () => {
    const zip = await writeZip('s1.zip', { 'notes..txt': 'a', '.config': 'b' });
    await service.extractZip(zip, path.join(submissions, 's1'));
    expect(await writtenFiles()).toHaveLength(2);
  });
});

describe('invalid archives', () => {
  it.each([
    ['../outside.txt'],
    ['folder/../../outside.txt'],
    ['folder\\..\\..\\outside.txt'],
    ['/outside.txt'],
    ['C:\\outside.txt'],
  ])('rejects the entry path %s and writes nothing', async (name) => {
    for (const files of [{ [name]: 'x' }, { 'main.c': 'main', [name]: 'x' }]) {
      const zip = await writeZip('s1.zip', files);
      await expect(service.extractZip(zip, path.join(submissions, 's1'))).rejects.toThrow(
        'invalid entry path',
      );
      expect(await writtenFiles()).toEqual([]);
    }
  });

  it('skips invalid archives and imports the others', async () => {
    await writeZip('good.zip', { 'main.c': 'main' });
    await writeZip('bad.zip', { 'main.c': 'main', '../outside.txt': 'x' });
    await fs.writeFile(path.join(zips, 'broken.zip'), 'not a zip');
    expect(await service.extractAll(zips, submissions)).toEqual(['good']);
    expect(await writtenFiles()).toEqual(['project/submissions/good/main.c']);
  });

  it('skips file names that are not usable as a student ID', async () => {
    await fs.mkdir(path.join(submissions, 'existing'));
    await fs.writeFile(path.join(submissions, 'existing', 'main.c'), 'main');
    await writeZip('..zip', { 'main.c': 'x' });
    await writeZip('...zip', { 'main.c': 'x' });
    expect(await service.extractAll(zips, submissions)).toEqual([]);
    expect(await writtenFiles()).toEqual(['project/submissions/existing/main.c']);
  });
});
