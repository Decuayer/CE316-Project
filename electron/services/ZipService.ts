import path from 'path';
import fs from 'fs/promises';
import AdmZip from 'adm-zip';
import { FileService } from './FileService';

/**
 * ZipService - Task 6 [R6]
 *
 * Handles batch extraction of student ZIP submissions.
 *
 * Uses adm-zip (pure-JS) so the app does not depend on any system unzip
 * binary - keeps the Windows installer self-contained.
 *
 * Per evaluation-flow-design.md "Step details > 1. Extract ZIP":
 *   - studentId = ZIP filename without the .zip extension
 *   - Each ZIP is extracted into projectSubmissionsDir/<studentId>/
 *
 * MODULE OWNER: GÖRKE GÖYNÜGÜR [ZipService Modülü]
 * IPC: execution.ipc.ts (importZips, getStudents handler'ları)
 */
export class ZipService {
  private fileService = new FileService();

  /**
   * Retrieves absolute paths of all .zip files in the given directory.
   */
  async processDirectory(dirPath: string): Promise<string[]> {
    const files = await this.fileService.listFiles(dirPath);
    return files
      .filter(file => file.toLowerCase().endsWith('.zip'))
      .map(file => path.join(dirPath, file));
  }

  /**
   * Extracts a single ZIP file to the target directory.
   *
   * Flattening logic: if the ZIP contains exactly one top-level directory
   * (the common student submission pattern: `20230001/main.c`), the contents
   * of that directory are extracted directly into `targetDir` so that
   * `targetDir/main.c` is the final path — not `targetDir/20230001/main.c`.
   *
   * Otherwise the entries are extracted with their own paths.
   *
   * Every entry path is checked before the first file is written, so an archive
   * with an invalid path is rejected as a whole.
   *
   * Throws if extraction fails.
   */
  async extractZip(zipPath: string, targetDir: string): Promise<void> {
    try {
      const entries = new AdmZip(zipPath).getEntries();

      // Determine if all entries share a single top-level directory
      const topLevelDirs = new Set<string>();
      for (const entry of entries) {
        const parts = entry.entryName.split('/');
        if (parts[0]) topLevelDirs.add(parts[0]);
      }
      const prefix = topLevelDirs.size === 1 ? [...topLevelDirs][0] + '/' : '';

      const planned = [];
      for (const entry of entries) {
        const relativePath = prefix && entry.entryName.startsWith(prefix)
          ? entry.entryName.slice(prefix.length)
          : entry.entryName;

        if (!relativePath) continue; // skip the directory entry itself
        this.assertValidEntryPath(entry.entryName);
        planned.push({ entry, destPath: this.resolveInside(targetDir, relativePath) });
      }

      await this.fileService.ensureDir(targetDir);
      for (const { entry, destPath } of planned) {
        if (entry.isDirectory) {
          await this.fileService.ensureDir(destPath);
        } else {
          await this.fileService.ensureDir(path.dirname(destPath));
          await fs.writeFile(destPath, entry.getData());
        }
      }
    } catch (error: any) {
      throw new Error(`ZIP extraction failed for ${zipPath}: ${error.message}`);
    }
  }

  /**
   * Returns the student ID for a ZIP file: its name without the extension.
   * Throws if the name cannot be used as a folder name.
   */
  studentIdFromZip(zipPath: string): string {
    const studentId = path.basename(zipPath, path.extname(zipPath)).trim();
    if (!studentId || /^\.+$/.test(studentId)) {
      throw new Error(`Invalid ZIP file name: ${path.basename(zipPath)}`);
    }
    return studentId;
  }

  /** Accepts only relative entry paths without parent-directory segments. */
  private assertValidEntryPath(entryName: string): void {
    const segments = entryName.split(/[\\/]/);
    if (path.posix.isAbsolute(entryName) || path.win32.isAbsolute(entryName)
      || /^[a-z]:/i.test(entryName) || segments.includes('..') || entryName.includes('\0')) {
      throw new Error('Archive contains an invalid entry path');
    }
  }

  /** Joins a relative path to a directory and checks that the result is inside it. */
  private resolveInside(directory: string, relativePath: string): string {
    const root = path.resolve(directory);
    const resolved = path.resolve(root, relativePath);
    if (!resolved.startsWith(root + path.sep)) {
      throw new Error('Archive contains an invalid entry path');
    }
    return resolved;
  }

  /**
   * Extracts all ZIP files from dirPath into projectSubmissionsDir.
   * Skips corrupted ZIPs and continues with the next one.
   * Cleans up the target directory if extraction fails so the student
   * does not appear as a ghost entry in subsequent pipeline runs.
   * Returns an array of successfully extracted student IDs.
   */
  async extractAll(dirPath: string, projectSubmissionsDir: string): Promise<string[]> {
    const zipFiles = await this.processDirectory(dirPath);
    const successfulExtractions: string[] = [];

    for (const zipFile of zipFiles) {
      let studentId: string;
      try {
        studentId = this.studentIdFromZip(zipFile);
      } catch (error) {
        console.error(`Skipping ${zipFile} due to error:`, error);
        continue;
      }
      const targetDir = path.join(projectSubmissionsDir, studentId);

      try {
        await this.extractZip(zipFile, targetDir);
        successfulExtractions.push(studentId);
      } catch (error) {
        console.error(`Skipping ${zipFile} due to error:`, error);
        // Remove the empty directory so it doesn't show up as a ghost student
        try {
          await this.fileService.deleteDir(targetDir);
        } catch {
          // ignore cleanup errors
        }
      }
    }

    return successfulExtractions;
  }

  /**
   * Lists all student directories (student IDs) inside projectSubmissionsDir.
   */ 
  async listStudents(_projectSubmissionsDir: string): Promise<string[]> {
    return await this.fileService.listDirs(_projectSubmissionsDir);
  }
}

