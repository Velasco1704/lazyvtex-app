## What and why

One or two sentences: what changes for the user or the code, and why.

## Checklist

- [ ] `npm run check` is green locally and CI is green.
- [ ] Every behaviour change has a test that fails without it.
- [ ] No comments anywhere (the lint checks code, styles and YAML; Markdown has no HTML comments either).
- [ ] Imports respect the layers and add no cycle (`npx tsx scripts/check-boundaries.ts`).
- [ ] The security rules of CONTRIBUTING.md are untouched, or the change to one is called out here for review.
- [ ] UI copy is in English, the mouse still reaches every action, and no vim-style keys were added.
- [ ] Commits are conventional and carry no attribution lines.
- [ ] If `macos/` or what it loads changed: `swift build --package-path macos` and the native self tests pass.
- [ ] Docs and help text are updated for any new command, option or message.
