# Known issues

The TypeScript refactor kept the app's behaviour exactly as it was, bugs included, and listed here the bugs it found. Nineteen of them were then fixed, each with a test that reproduces it first. What remains is below: issues found while fixing the others, and two entries that are not bugs to fix in code. Fix each on its own, with a test that reproduces it first.

| Area | Issues |
| --- | --- |
| [Master Data](#master-data) | 3 |
| [File finder](#file-finder) | 1 |
| [VTEX CLI](#vtex-cli) | 2 |
| [Whole page](#whole-page) | 1 |
| [Native self tests](#native-self-tests) | 1 |
| [End-to-end tests](#end-to-end-tests) | 1 |

## Master Data

**The switch of a trigger row throws when the entry is a string, a number or a boolean.**
- Where: the Triggers view, `src/features/master-data/ui/triggers.ts`.
- When: a schema saved elsewhere has a string, a number, `true` or `false` in its `v-triggers` list and you click the on/off switch of that row.
- Impact: an uncaught error ("Cannot create property 'active' on string"); the row can still be removed with Remove, and Save stops with "A trigger is a JSON object" until it is.

**A render can drop what is being typed in the other draft fields of the visual schema editor.** (read in the code, not reproduced)
- Where: `src/features/master-data/ui/schema-editor.ts`. Only the property name field keeps its text across a render.
- When: anything schedules a render while another draft field has the focus, for example "Allowed values" with a trailing ", ".
- Impact: the unfinished part of the text is lost on the next frame.

**A schema with no properties draws an empty document form with no way to switch to JSON.** (read in the code, not reproduced)
- Where: the document view, `src/features/master-data/ui/documents.ts` and `src/features/master-data/ui/doc-form.ts`.
- When: a document is open in the Form view and a schema without properties is picked.
- Impact: an empty form and no Form/JSON toggle until another schema is picked.

## File finder

**The finder highlights the wrong letters for a path whose lower-case form has another length.**
- Where: `markTerms` in `src/shared/fuzzy.ts`.
- When: a path contains a character such as `İ`, whose lower case is two code units.
- Impact: cosmetic; the file is ranked correctly, but the highlighted letters are shifted.

## VTEX CLI

**A vtex command that is waiting for the CLI starts with no command when the login-shell probe throws.**
- Where: `spawnVtex` in `src/platform/process.ts` and the start-up in `src/app/boot.ts`.
- When: a command is started in the first moments after start-up and reading the login shell's environment then fails with an error.
- Impact: the bridge rejects the command and the job ends with that error; the page already shows the start-up error screen in that case.

**A command that asked for a confirmation keeps running after it finished, except a release.** (read in the CLI and reproduced with its prompt module alone, not with these commands)
- Where: `startJob` in `src/features/output/jobs.ts` gives every command a pipe as its input, and the CLI's process does not end while that pipe is open once it has asked something.
- When: promoting or resetting a workspace, finishing an A/B test or updating every installed app, after the question in the Output panel was answered.
- Impact: the command does its work, but its row stays as running until you press Stop, and what the row refreshes on its end waits for that. A release ends by itself since it got an `inputEnd`; the others need theirs, and each must be read in the CLI first, because closing the input before a later question makes the CLI take it as a cancel.

## Whole page

**The bundle runs in strict mode; the page before the refactor did not.**
- Where: the app script of `dist/index.html` (esbuild adds `"use strict"` for ES module input).
- When: code writes to a read-only property, on a path no test covers.
- Impact: that write now throws instead of being ignored. A scan found no such write and every test passes; this is the residual risk of the module conversion, not a bug with a fix.

## Native self tests

**`--selftest terminal` failed once right after `swift build`.**
- Where: `macos/Sources/LazyVtex/SelfTest.swift`.
- When: the first run after a fresh build; later runs passed with no change, and it has not failed again.
- Impact: a red self test that is not a bug in the app; run it again before investigating.
