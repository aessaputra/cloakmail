# Test organization: `tests/` vs `scripts/`

Research date: 2026-12-07. Node.js version in the workspace: v26.13.1. Official docs read: Node.js v26.14.0 and npm CLI v11.21.3.

## Question

Where should this repo keep tests, and what command should run them?

## Current state

- The test command is a working-tree addition, not yet committed:
  `"test": "node --experimental-strip-types --test scripts/*.test.ts"` (`package.json:11`).
- Tests already live next to operational scripts: `scripts/security.test.ts` and `scripts/migration.test.ts`.
  Each imports `test` from `node:test` (`scripts/security.test.ts:2`, `scripts/migration.test.ts:2`).
- `scripts/` also holds scripts that are meant to be run directly, not by the test runner:
  `seed-admin.ts`, `migrate.ts`, `generate-schema.ts` (`package.json:12-15`).
- TypeScript is executed directly (no build step for tests). The project uses `"type": "module"` (`package.json:4`).

## Key finding

Use a `tests/` directory with every test file named `*.test.ts`, and run tests with bare `node --test`
(through `npm test`). The directory name `tests` is not itself special to Node; the `*.test.ts` filename is.
Keeping tests in `scripts/` also works, because the same filename pattern matches there, but it mixes tests
with deploy/utility scripts and the current shell-expanded glob is less portable than Node's own discovery.

## Evidence

### 1. Node's default discovery patterns

Running `node --test` with no path arguments runs every file matching these patterns
([Node.js Test runner, "Running tests from the command line"](https://nodejs.org/docs/latest-v26.x/api/test.html#running-tests-from-the-command-line)):

```
**/*.test.{cjs,mjs,js}
**/*-test.{cjs,mjs,js}
**/*_test.{cjs,mjs,js}
**/test-*.{cjs,mjs,js}
**/test.{cjs,mjs,js}
**/test/**/*.{cjs,mjs,js}
```

Unless `--no-strip-types` is supplied, the same six patterns are also matched for `{cts,mts,ts}`.
So `*.test.ts` is discovered anywhere in the tree, including under `tests/`.

Consequences:

- `tests/security.test.ts` is discovered by bare `node --test`.
- `tests/helpers.ts` is not discovered, because it lacks the `.test` filename segment.
- Only the singular directory `test/` is matched as a whole-directory pattern (`**/test/**/*`).
  A `tests/` directory gets no such treatment; its files must match a filename pattern.
- The repo's current `scripts/*.test.ts` also matches `**/*.test.ts`, so bare `node --test` already
  runs the two existing tests.

### 2. Verified locally on Node v26.13.1

A temporary fixture with `test/c.ts`, `tests/a.test.ts`, `tests/b.ts`, and `scripts/d.test.ts` produced:

- `node --test`: ran `scripts/d.test.ts`, `test/c.ts`, and `tests/a.test.ts`; did not run `tests/b.ts`.
- `node --test "tests/**/*.test.ts"`: ran only `tests/a.test.ts`.

This confirms the documented patterns: `tests/` works through the `*.test.ts` pattern, not through a
directory rule, while `test/` is matched as a directory.

### 3. Quoted globs, not shell-expanded globs

The same Node page says extra glob patterns can be passed as final arguments, and that globs
"should be enclosed in double quotes on the command line to prevent shell expansion, which can reduce
portability across systems"
([Node.js Test runner](https://nodejs.org/docs/latest-v26.x/api/test.html#running-tests-from-the-command-line)).

npm runs package scripts with `/bin/sh` on POSIX and `cmd.exe` on Windows by default
([npm-test configuration, `script-shell`](https://docs.npmjs.com/cli/v11/commands/npm-test#configuration)).
An unquoted `scripts/*.test.ts` depends on the shell expanding it; `cmd.exe` does not. Bare `node --test`,
or a quoted glob, avoids that dependency.

### 4. `npm test` and `node --run test`

`npm test` runs the `test` property of `scripts` in `package.json`
([npm-test](https://docs.npmjs.com/cli/v11/commands/npm-test)).
Node also provides `node --run test`, which runs the same script directly; it intentionally does not run
`pre`/`post` scripts or package-manager-specific environment variables
([Node.js CLI, `--run`](https://nodejs.org/docs/latest-v26.x/api/cli.html#--run)).
Either entry point is official. `npm test` is the conventional one for an npm project; `node --run test`
is a faster Node-only alternative.

### 5. Type stripping is already on by default

- Type stripping is stable and enabled by default since v23.6.0 / v22.18.0; it became stable in
  v25.2.0 / v24.12.0 ([Node.js Modules: TypeScript, History and Type stripping](https://nodejs.org/docs/latest-v26.x/api/typescript.html#type-stripping)).
- The flag was renamed from `--no-experimental-strip-types` to `--no-strip-types`
  ([Node.js CLI, `--no-strip-types`](https://nodejs.org/docs/latest-v26.x/api/cli.html#--no-strip-types)).
  Current docs do not document `--experimental-strip-types`; `node --help` on v26.13.1 still lists it
  as an alias, but it is redundant.
- Therefore `--experimental-strip-types` in the current `test` script can be dropped on Node 26. Keeping it
  only matters if Node 22.6-22.17 must be supported, where stripping existed but was not on by default.

Project signals agree with Node 26: `@types/node` is `^26.6.6` (`package.json:25`), and `erasableSyntaxOnly`
plus `verbatimModuleSyntax` are enabled (`tsconfig.api.json`, `tsconfig.node.json`), matching Node's
type-stripping constraints.

### 6. Test files run independently, so location is not behavior

With the default process isolation, each matching test file runs in its own child process; a file passing
means its process exited 0, and test files need not even use `node:test`
([Node.js Test runner, "Test runner execution model"](https://nodejs.org/docs/latest-v26.x/api/test.html#test-runner-execution-model)).
Moving the two files from `scripts/` to `tests/` therefore changes only discovery and organization, not
test semantics, provided imports keep working.

Node strips TypeScript without reading `tsconfig.json`, and import specifiers must include the file
extension (`import './file.ts'`) ([Node.js Modules: TypeScript, "Determining module system"](https://nodejs.org/docs/latest-v26.x/api/typescript.html#determining-module-system)).
The tests already import `../lib/...ts` with extensions, so a move to `tests/` at the same depth leaves
those specifiers valid.

## Recommendation

1. Move the two test files into `tests/`:

   ```
   scripts/security.test.ts   -> tests/security.test.ts
   scripts/migration.test.ts  -> tests/migration.test.ts
   ```

   Imports such as `../lib/crypto.ts` and `../db/migrations/...` remain correct because `tests/` is at
   the same depth as `scripts/`.

2. Set the script to bare discovery:

   ```json
   "test": "node --test"
   ```

   This uses Node's own glob handling, finds `tests/*.test.ts`, and keeps `scripts/` for operational
   entrypoints. Run it with `npm test` (or `node --run test`).

3. If tests must be scoped to one directory, use a quoted glob:

   ```json
   "test": "node --test \"tests/**/*.test.ts\""
   ```

   Quote it so the shell does not expand it, per the Node docs.

4. Do not rely on `tests/` alone to select test files. Name each test `*.test.ts`; helper modules without
   that segment will not be run.

## Alternatives considered

- Keep tests in `scripts/`. Works with bare `node --test`, because `**/*.test.ts` matches. Rejected as the
  default recommendation because the directory already means "runnable operational scripts" and because
  the current unquoted `scripts/*.test.ts` glob is shell-dependent.
- Rename `scripts/` tests only and keep the explicit glob. This leaves the organization problem and the
  portability issue in place.
- Use `test/` (singular). Node treats that directory as a discovery root (`**/test/**/*`), but `tests/`
  plus `*.test.ts` naming gives the same result without adopting a directory name that Node reserves
  special meaning for.

## Sources

All claims above are from these primary sources, plus the local repository files cited inline.

- Node.js v26 Test runner: https://nodejs.org/docs/latest-v26.x/api/test.html
- Node.js v26 Modules: TypeScript: https://nodejs.org/docs/latest-v26.x/api/typescript.html
- Node.js v26 Command-line API: https://nodejs.org/docs/latest-v26.x/api/cli.html
- npm CLI v11 `npm test`: https://docs.npmjs.com/cli/v11/commands/npm-test
