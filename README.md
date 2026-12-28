# Integrated Assignment Environment (IAE)

A desktop application that compiles, runs and checks batches of programming assignments. Import the students' ZIP files, run them all with one configuration, and compare each program's output with the expected output.

Team project for CE 316 Programming Paradigms, Izmir University of Economics (Section 2, Team 3). The released versions are working prototypes.

## Features

- **Configurations** for any language with a command-line compiler or interpreter; they can be exported to and imported from JSON files
- **Projects** that combine a configuration, the program input and the expected output, typed in or read from a file
- **Batch import** of ZIP files, from a folder or by selecting files; the file name becomes the student ID
- **Evaluation** of all submissions one after another, with a 10-second limit for compiling and for running
- **Results** per student: status, compiler output, actual and expected output, plus a note and a score from the instructor
- **Local storage** in an SQLite database

| Status | Meaning |
| --- | --- |
| Pass / Fail | The program ran, and its output did or did not match |
| Compile error | The compiler failed or was not found |
| Runtime error | The program ended with an error |
| Timeout | The program was stopped after 10 seconds |
| Missing source | The expected source file was not in the ZIP |

Before the comparison, carriage returns and white space at the start and end of the output are removed.

## Installation

Installers for Windows (`.exe`) and macOS (`.dmg`, Apple silicon and Intel) are on the [Releases](https://github.com/Decuayer/CE316-Project/releases) page. The builds are not signed for macOS, so the first start may need right-click → **Open**.

The compilers and interpreters you want to use, such as `gcc`, `javac` or `python3`, must be installed and on the `PATH`.

> [!WARNING]
> Submissions run directly on your computer with your user rights. Only evaluate code that you trust, or use a virtual machine.

## Example configuration

| Field | C | Python |
| --- | --- | --- |
| Source file | `main.c` | `main.py` |
| Compile command | `gcc` | (empty) |
| Compile arguments | `-o {{outputName}} {{sourceFile}}` | (empty) |
| Run command | `./{{outputName}}` | `python3` |
| Run arguments | `{{args}}` | `{{sourceFile}} {{args}}` |

`{{sourceFile}}` is the source file name, `{{outputName}}` the same name without its extension, and `{{args}}` the project input with one argument per line.

## Development

The release workflow uses Node.js 20.

```bash
git clone https://github.com/Decuayer/CE316-Project.git
cd CE316-Project
npm ci
npm run dev      # start the app in development mode
npm run build    # type-check and build
npm run dist     # build and package an installer
```

Built with Electron, React, TypeScript, Tailwind CSS and better-sqlite3.

```text
electron/    Main process: windows, IPC handlers and services
src/         User interface (React)
shared/      Types and the database schema
test/        Unit tests, and a script that generates sample submissions
docs/        Design notes and plans
```

A version tag such as `v1.1.2` starts the workflow that builds the installers and publishes a release.

### Tests

`npm test` runs the unit tests with Vitest. They cover the ZIP import and Clean Up. The user interface and the other services have no automated tests, and no workflow runs the tests on pull requests.

`test/generate_test_zips.sh` creates sample submissions for manual tests in C, Python, Java and Haskell.

## Contributors

See the [contributors page](https://github.com/Decuayer/CE316-Project/graphs/contributors).

## License and third-party material

The team's own code and documents are under the [MIT License](LICENSE). The license does not cover course material or other third-party content; see [NOTICE.md](NOTICE.md).
