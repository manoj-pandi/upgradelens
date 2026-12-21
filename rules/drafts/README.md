# AI-drafted rules

Files here are **drafts written by an AI** (Gemini) from public information only: npm, GitHub release notes and published `.d.ts` files. They are created by `npm run watch:draft` (see `scripts/watch/`).

- They are **data only**. The scanner never reads this folder, and nothing here is ever run or imported.
- Each draft has a `.json` file (the rules) and a `.md` summary for reviewers.
- To turn a draft into a real rule, a person checks it against its sources, then writes the scanner code, the tests and the entry in `lib/ruleMeta.ts` by hand.

`npm run watch:compare -- rules/drafts/<file>.json` shows how a draft lines up with the real rules.
