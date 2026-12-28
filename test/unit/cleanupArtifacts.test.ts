import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Project } from '../../shared/types';
import { ExecutionService } from '../../electron/services/ExecutionService';

// Node.js plays the compiler and the interpreter, so no other tools are needed.
const COMPILE = `
const fs = require('fs');
fs.copyFileSync('main.js', 'main');
fs.writeFileSync('main.o', 'object file');
`;

let root: string;
let studentDir: string;
let compiler: string;
const service = new ExecutionService();

function project(overrides: Partial<Project['configuration']> = {}): Project {
  return {
    id: 'p1',
    name: 'Homework',
    configurationId: 'c1',
    configuration: {
      id: 'c1',
      name: 'Test',
      language: 'JavaScript',
      compileCommand: process.execPath,
      compileArgs: compiler,
      runCommand: process.execPath,
      runArgs: '{{sourceFile}}',
      sourceFileExpected: 'main.js',
      createdAt: '',
      updatedAt: '',
      ...overrides,
    },
    input: { type: 'text', value: '' },
    expectedOutput: { type: 'text', value: 'ok' },
    submissionsDir: path.dirname(studentDir),
    createdAt: '',
    updatedAt: '',
  };
}

async function submit(files: Record<string, string>): Promise<void> {
  for (const [name, content] of Object.entries(files)) {
    const file = path.join(studentDir, name);
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, content);
  }
}

async function files(): Promise<string[]> {
  const all = await fs.readdir(studentDir, { recursive: true });
  return all.map((f) => f.split(path.sep).join('/')).sort();
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'iae-clean-'));
  studentDir = path.join(root, 'project', 'submissions', 's1');
  await fs.mkdir(studentDir, { recursive: true });
  compiler = path.join(root, 'compile.cjs');
  await fs.writeFile(compiler, COMPILE);
});

afterEach(() => fs.rm(root, { recursive: true, force: true }));

describe('cleanupArtifacts', () => {
  it('deletes build output and keeps all submitted files', async () => {
    await submit({ 'main.js': "console.log('ok')", 'helper.h': 'h', 'data/input.txt': '1' });
    expect((await service.runStudent(studentDir, project())).status).toBe('pass');
    expect(await files()).toContain('main.o');

    await service.cleanupArtifacts(project());
    expect(await files()).toEqual(['data', 'data/input.txt', 'helper.h', 'main.js']);
  });

  it('deletes files and folders that the program created', async () => {
    await submit({
      'main.js':
        "const fs = require('fs'); fs.mkdirSync('cache', { recursive: true }); fs.writeFileSync('cache/a.tmp', 'x'); console.log('ok')",
    });
    await service.runStudent(studentDir, project());
    await service.cleanupArtifacts(project());
    expect(await files()).toEqual(['main.js']);
  });

  it('keeps a submitted file that the program changed', async () => {
    await submit({
      'main.js': "require('fs').appendFileSync('log.txt', 'more'); console.log('ok')",
      'log.txt': 'start',
    });
    await service.runStudent(studentDir, project());
    await service.cleanupArtifacts(project());
    expect(await files()).toEqual(['log.txt', 'main.js']);
  });

  it('deletes nothing before the first evaluation', async () => {
    await submit({ 'main.js': 'x', 'helper.h': 'h' });
    await service.cleanupArtifacts(project());
    expect(await files()).toEqual(['helper.h', 'main.js']);
  });

  it('still knows the artifacts after several evaluations and an app restart', async () => {
    await submit({ 'main.js': "console.log('ok')", 'helper.h': 'h' });
    await service.runStudent(studentDir, project());
    await service.runStudent(studentDir, project({ compileCommand: undefined }));
    await new ExecutionService().cleanupArtifacts(project());
    expect(await files()).toEqual(['helper.h', 'main.js']);
  });

  it('keeps a file that a new import put in the place of an artifact', async () => {
    await submit({ 'main.js': "console.log('ok')" });
    await service.runStudent(studentDir, project());
    await submit({ 'main.o': 'submitted by the student' });
    await service.cleanupArtifacts(project());
    expect(await files()).toEqual(['main.js', 'main.o']);
  });

  it('cleans up after a failed run', async () => {
    await submit({ 'main.js': 'process.exit(1)', 'helper.h': 'h' });
    expect((await service.runStudent(studentDir, project())).status).toBe('runtime_error');
    await service.cleanupArtifacts(project());
    expect(await files()).toEqual(['helper.h', 'main.js']);
  });
});
