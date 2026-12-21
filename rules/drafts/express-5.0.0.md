# AI-drafted rules: express 4.22.3 → 5.0.0

> ⚠️ **AI-drafted. Check every rule against the sources before turning it into a real rule.**
> Drafts are never used by the scanner. A real rule needs scanner code, tests, and an entry in `lib/ruleMeta.ts`.

- Model: `gemini-helium`, created 2026-12-21T09:23:06.771Z
- Rules: 1

## How draft kinds map to our rule kinds

| Draft kind | Real rule kind |
| --- | --- |
| removed | removed |
| renamed | removed |
| signature-changed | removed |
| behavior-changed | behavior |

## Rules

### D1 · app.del renamed to app.delete

- Kind: renamed → **removed** · Confidence: high
- Old: `app.del(path, handler) ` · New: `app.delete(path, handler) `
- Before: `app.del('/items/:id', handler);`
- After: `app.delete('/items/:id', handler);`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

The app.del method has been removed in Express 5. Use app.delete instead.

## Sources

Only this public text was sent to the AI.

- [Type definitions: @types/express 4.17.25 → 5.0.6](https://cdn.jsdelivr.net/npm/@types/express@5.0.6/index.d.ts): 184 characters
- [Type definitions: @types/express-serve-static-core 4.19.9 → 5.1.5](https://cdn.jsdelivr.net/npm/@types/express-serve-static-core@5.1.5/index.d.ts): 273 characters
- [Release notes v5.0.0](https://github.com/expressjs/express/releases/tag/v5.0.0): 8949 characters
- [Release notes v5.0.0-beta.3](https://github.com/expressjs/express/releases/tag/v5.0.0-beta.3): 93 characters
- [Release notes 5.0.0-beta.2](https://github.com/expressjs/express/releases/tag/5.0.0-beta.2): 7390 characters
- [Release notes v5.0.0-beta.1](https://github.com/expressjs/express/releases/tag/v5.0.0-beta.1): 1511 characters
- [Release notes 5.0.0-alpha.8](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.8): 105 characters
- [Release notes 5.0.0-alpha.7](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.7): 764 characters
- [Release notes 5.0.0-alpha.6](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.6): 327 characters
- [Release notes 5.0.0-alpha.5](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.5): 103 characters
- [Release notes 5.0.0-alpha.4](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.4): 478 characters
- [Release notes 5.0.0-alpha.3](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.3): 529 characters
- [Release notes 5.0.0-alpha.2](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.2): 473 characters
- [Release notes 5.0.0-alpha.1](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1): 774 characters
