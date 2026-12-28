import fs from 'fs/promises';
import path from 'path';

/** Size and modification time of a file; changes when the file is written again. */
type Fingerprint = string;

/** Relative file path -> fingerprint. */
export type Snapshot = Record<string, Fingerprint>;

/**
 * Remembers which files were created by compiling or running a submission.
 *
 * The list of each student is stored next to the submissions folder
 * (`<project>/artifacts/<studentId>.json`), so it is still there after a
 * restart and never mixes with the student's own files.
 */
export class ArtifactStore {
  /** Lists all files in a folder and its subfolders. */
  async snapshot(directory: string): Promise<Snapshot> {
    const result: Snapshot = {};
    const visit = async (relativeDir: string): Promise<void> => {
      const entries = await fs.readdir(path.join(directory, relativeDir), { withFileTypes: true });
      for (const entry of entries) {
        const relativePath = path.join(relativeDir, entry.name);
        if (entry.isDirectory()) {
          await visit(relativePath);
        } else {
          const { size, mtimeMs } = await fs.lstat(path.join(directory, relativePath));
          result[relativePath] = `${size}:${mtimeMs}`;
        }
      }
    };
    await visit('');
    return result;
  }

  /**
   * Updates the list after an evaluation.
   *
   * Artifacts are the files the compiler created or overwrote, the files the
   * program created, and artifacts of earlier evaluations that still exist.
   * A file that the program only changed belongs to the submission.
   */
  async record(
    studentDir: string,
    sourceFile: string,
    before: Snapshot,
    compiled: Snapshot,
    after: Snapshot,
  ): Promise<void> {
    const earlier = await this.load(studentDir);
    const artifacts: Snapshot = {};
    for (const [file, fingerprint] of Object.entries(after)) {
      if (file === path.normalize(sourceFile)) continue;
      const created = !(file in before);
      const writtenByCompiler = file in compiled && compiled[file] !== before[file];
      const knownArtifact = file in earlier && earlier[file] === before[file];
      if (created || writtenByCompiler || knownArtifact) artifacts[file] = fingerprint;
    }
    const recordPath = this.recordPath(studentDir);
    await fs.mkdir(path.dirname(recordPath), { recursive: true });
    await fs.writeFile(recordPath, JSON.stringify(artifacts, null, 2), 'utf-8');
  }

  /**
   * Deletes the recorded artifacts of a student.
   *
   * A file that was replaced since the last evaluation, for example by
   * importing the submission again, is kept.
   */
  async clean(studentDir: string): Promise<void> {
    const artifacts = await this.load(studentDir);
    const current = await this.snapshot(studentDir);
    for (const [file, fingerprint] of Object.entries(artifacts)) {
      if (current[file] !== fingerprint) continue;
      await fs.unlink(path.join(studentDir, file));
      await this.removeEmptyParents(studentDir, file);
    }
    await fs.rm(this.recordPath(studentDir), { force: true });
  }

  private async load(studentDir: string): Promise<Snapshot> {
    try {
      return JSON.parse(await fs.readFile(this.recordPath(studentDir), 'utf-8')) as Snapshot;
    } catch {
      return {}; // Not evaluated yet, or the list cannot be read: nothing is known to be an artifact.
    }
  }

  private recordPath(studentDir: string): string {
    const submissionsDir = path.dirname(studentDir);
    return path.join(path.dirname(submissionsDir), 'artifacts', `${path.basename(studentDir)}.json`);
  }

  /** Removes folders that are empty after deleting an artifact, such as `__pycache__`. */
  private async removeEmptyParents(studentDir: string, file: string): Promise<void> {
    for (let dir = path.dirname(file); dir !== '.'; dir = path.dirname(dir)) {
      try {
        await fs.rmdir(path.join(studentDir, dir));
      } catch {
        return; // Not empty
      }
    }
  }
}
