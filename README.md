# 🔍 UpgradeLens

**Finds the code that breaks when you upgrade Express 4 to Express 5, fixes the safe parts, and explains the rest.**

[Live site](https://upgradelens.vercel.app) · [Install the GitHub App](https://github.com/apps/upgradelens-scanner) · [Run it locally](#-run-it-locally)

<!-- demo GIF: docs/demo.gif -->

Scope today: JavaScript and TypeScript projects that use npm, and one upgrade: **Express 4 → 5**.

---

## Why

Upgrading a dependency to a new major version breaks code. Some changes crash the app. Others quietly change how it behaves, with no error at all.
To find them by hand, you read the migration guide and search the whole codebase. Then you fix each line yourself.
UpgradeLens reads the code for you, points to each line, and fixes the changes that are safe to fix automatically.

---

## What it does

### 1. Scan and fix (website)

- Paste a **public** GitHub repo. UpgradeLens reads every JavaScript and TypeScript file at the latest commit and lists each line that breaks in Express 5, with a link to that exact line on GitHub.
- Safe changes come with a ready fix: review each one as a diff, or download all of them as one `.patch` file for `git apply`.
- **Open PR with fixes:** with the UpgradeLens GitHub App installed on the repo, one click opens a pull request with the safe fixes on a new branch. The commit is made through GitHub's API, so it shows as **Verified**. The owner always reviews and merges.

### 2. Automatic on pull requests

When the GitHub App is installed and a pull request changes `express` from version 4 to version 5 in the root `package.json`:

- The app leaves **one comment** with the results and a link to the full report. Each new commit updates that same comment.
- In a **public** repo, when the PR comes from a branch in the **same repo** (not a fork), it also pushes **one commit** with the safe fixes to that PR's branch. It never pushes to the default branch.
- Private repos and forks only get a comment.
- To turn off the automatic commit, add `.github/upgradelens.yml` to the repo:

  ```yaml
  autofix: false   # comment only. The default is true.
  ```

### 3. Keeps up with new versions

A daily GitHub Actions job ([`watch-versions.yml`](.github/workflows/watch-versions.yml)) checks npm for a new **major** version of each package in [`watched.json`](watched.json). Today that is only Express. When it finds one, it:

1. reads the public release notes and compares the published type definitions (`.d.ts` files),
2. asks Google Gemini to **draft** rules as JSON, and checks the answer with zod,
3. opens an approval pull request with the draft in [`rules/drafts/`](rules/drafts/).

A person reviews every draft. Drafts are data only: the scanner never uses them. A rule worth keeping is written and tested by hand, like every other rule.

In a test on the Express 4→5 upgrade, AI-drafted rules covered all 13 hand-written rules (12 matched automatically, 1 checked by hand).

---

## Safe fixes vs needs review

There are 13 hand-written rules, taken from the [official Express 5 migration guide](https://expressjs.com/en/guide/migrating-5) ([`lib/ruleMeta.ts`](lib/ruleMeta.ts)). Only the rules listed in [`lib/fixes/safeRules.ts`](lib/fixes/safeRules.ts) are ever fixed automatically.

| Fixed automatically | Old code | New code |
| :---: | --- | --- |
| R1 | `app.del()` | `app.delete()` |
| R2 | `req.acceptsCharset()` and similar | `req.acceptsCharsets()` (plural) |
| R4 | `res.json(obj, status)` | `res.status(status).json(obj)` |
| R5 | `res.jsonp(obj, status)` | `res.status(status).jsonp(obj)` |
| R6 | `res.send(body, status)` | `res.status(status).send(body)` |
| R7 | `res.send(status)` | `res.sendStatus(status)` |
| R8 | `res.redirect(url, status)` | `res.redirect(status, url)` |
| R10 | `res.sendfile()` | `res.sendFile()` |

| Needs review | Old code | What changed |
| :---: | --- | --- |
| R3 | `req.param(name)` | Removed. Read `req.params`, `req.body` or `req.query` instead |
| R9 | `res.redirect('back')` | Removed. Use the `Referrer` header |
| C1 | `'/files/*'`, `'/:id?'` | Old route path syntax stops matching or throws |
| C2 | `req.query.page = 1` | `req.query` is now read-only |
| C3 | `express.urlencoded()` | The default changed to `extended: false` |

**Why some are never fixed automatically:** the right fix depends on what your code means. For example, `req.param('id')` could come from the URL, the body or the query string, and only you know which. Even a safe rule is left for review when UpgradeLens isn't sure the object is Express (medium confidence), or when the fix might not be correct, such as a relative path in `res.sendfile()`.

---

## How it fits together

```mermaid
flowchart TD
  subgraph A["Scan and fix (website)"]
    A1[Paste a public repo] --> A2["Scan JS/TS files<br/>Babel syntax tree, 13 rules"]
    A2 --> A3[Report with every breaking line]
    A3 --> A4["Safe fixes as a diff or .patch"]
    A4 --> A5["Open PR via the GitHub App"]
  end
  subgraph B["Automatic on pull requests"]
    B1["PR moves express 4 → 5<br/>in the root package.json"] --> B2["Check the webhook signature,<br/>handle each commit once"]
    B2 --> B3[Scan the PR's commit]
    B3 --> B4[One comment with the results]
    B3 --> B5{"Same public repo<br/>and autofix on?"}
    B5 -- yes --> B6[Push one commit with safe fixes]
  end
  subgraph C["Keeps up with new versions (daily)"]
    C1[New major version on npm?] --> C2["Public release notes<br/>+ type definition diff"]
    C2 --> C3["Gemini drafts rules as JSON,<br/>checked with zod"]
    C3 --> C4[Approval pull request]
    C4 --> C5["A person reviews and writes<br/>real rules by hand"]
  end
  C5 -. new rules .-> A2
```

---

## Safety and privacy

- **Public repos only for reports.** Scanning uses a read-only token for public repos, so a private repo can't be scanned. The webhook skips private repos with a short comment.
- **Code is never run.** Files are only parsed into a syntax tree.
- **Only safe, mechanical edits.** Fixes are small text edits on the exact call that was found. After fixing, each file is parsed again. If it no longer parses, none of that file's fixes are used, and its lines go to review.
- **Never overwrites work.** Commits use GitHub's `expectedHeadOid` check: if the branch moved since the scan, nothing is committed. It never pushes to a default branch or to a fork.
- **Webhooks are verified.** Every webhook's `X-Hub-Signature-256` is checked against `GH_WEBHOOK_SECRET` before anything else. Each delivery and each PR commit is handled only once, and the app ignores its own commits, so it can't loop.
- **Rate limits.** Each visitor can start 5 new scans and 5 pull requests per hour. The webhook runs at most 20 times per installation per hour.
- **AI only sees public data.** Gemini gets npm data, public release notes and published type definitions. Never anyone's code.
- **AI output is data, never code.** It is parsed as JSON, checked with zod, and never run or imported. Rules that cite a source that wasn't sent are dropped.
- **Secrets are never committed.** They live in `.env` files (ignored by git), Vercel settings and GitHub Actions secrets. Logs never contain tokens or file contents.

> **Note:** once the app is installed on a repo, any visitor can ask for one pull request per commit on that repo. The PR only holds safe fixes on its own branch, and the owner decides whether to merge. Checking that the visitor has write access (GitHub sign-in) is planned.

---

## Tech stack

| | |
| --- | --- |
| App | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Code analysis | Babel parser (`@babel/parser`, `@babel/traverse`) |
| GitHub | Octokit, a GitHub App (pull requests, webhook) |
| Database | MongoDB with Mongoose |
| Validation | zod |
| AI drafts | Google Gemini via `@google/genai` |
| Testing | Vitest |
| Automation | GitHub Actions |
| Hosting | Vercel |

---

## 🚀 Run it locally

**Prerequisites:** Node.js 22 (see [`.nvmrc`](.nvmrc)), a MongoDB database (a free MongoDB Atlas cluster works), and a fine-grained GitHub token with read-only access to public repositories.

```bash
git clone https://github.com/manoj-pandi/upgradelens.git
cd upgradelens
npm install
```

Copy [`.env.example`](.env.example) to `.env` (never commit it) and fill in what you need:

| Variable | What it is for |
| --- | --- |
| `GITHUB_TOKEN` | Reads public repos when scanning (read-only token) |
| `MONGODB_URI` | MongoDB connection string for reports and rate limits |
| `GH_APP_ID` | Your GitHub App's ID (optional: for "Open PR" and the webhook) |
| `GH_PRIVATE_KEY` | Your GitHub App's private key (optional) |
| `GH_APP_SLUG` | Your GitHub App's URL name, used for the install link (optional) |
| `GH_WEBHOOK_SECRET` | The same secret as in the app's webhook settings (optional) |
| `GEMINI_API_KEY` | Free Gemini API key for drafting rules (optional) |
| `GEMINI_MODEL` | Which Gemini model to use (optional, default `gemini-helium`) |

Without the optional ones, scanning works and the PR button is hidden.

```bash
npm run dev         # http://localhost:3000
npm test            # 367 tests at the last run (4 more need a real MongoDB: npm run test:db)
npm run lint
npm run typecheck
npm run build
```

**Version watcher.** PowerShell drops a bare `--` before npm sees it, so quote it (`'--'`) or call `npx tsx` directly:

```bash
npx tsx scripts/watch/check.ts --dry-run                       # any new major version? (npm run watch:check)
npx tsx scripts/watch/check.ts --version 6.0.0 --dry-run       # pretend 6.0.0 was published
npm run watch:draft '--' --version 5.0.0 --dry-run             # draft rules with Gemini, write nothing
npm run watch:compare '--' rules/drafts/express-5.0.0.json     # compare a draft with the real rules
```

**Testing the webhook locally.** GitHub can't reach `localhost`, so forward webhooks with [smee.io](https://smee.io) (free):

1. Open https://smee.io/new and use that URL as your GitHub App's webhook URL. Set a webhook secret, put the same value in `GH_WEBHOOK_SECRET`, and subscribe to the **Pull request** event.
2. Run the forwarder next to `npm run dev`:

   ```bash
   npx smee-client --url https://smee.io/<your-channel> --target http://localhost:3000/api/github/webhook
   ```

3. In a test repo with the app installed, open a PR that changes `express` from `^4` to `^5` in the root `package.json`.

---

## Project structure

```text
app/                 Pages and API routes (scan, fixes, open PR, GitHub App install and webhook)
components/          UI: home page, scan form, report view
lib/                 Scanner (13 rules), GitHub access, reports, rate limits
lib/fixes/           Fix engine: safe rules, text edits, diffs, .patch, PR content
lib/webhook/         Pull request webhook: upgrade check, settings file, comment, push
scripts/watch/       Version watcher: npm check, sources, Gemini draft, compare
rules/drafts/        AI-drafted rules waiting for review (data only)
tests/               Vitest tests and fixtures
.github/workflows/   The daily version watcher
```

---

## Limitations

- Only one upgrade today: **Express 4 → 5**.
- Only JavaScript and TypeScript projects that use npm. Reports only work for public repos.
- Some changes always need a person. The behavior changes (C1–C3) and some removed APIs (R3, R9) are reported, never fixed automatically.
- Like any tool that reads code without running it, it can't follow values only known at runtime. For example, `res.send(code)` where `code` is a variable isn't flagged. Always run your tests after upgrading.
- The webhook only reads the root `package.json`, so in a monorepo, a `package.json` in a subfolder isn't checked.
- The compare script matches drafts to real rules by a simple `object.method` name. It can miss a match, and a person still needs to read the "extra" list.
- AI drafts can be wrong, vague or incomplete. That is why a person reviews every one.

---

## Roadmap

- [x] Scan report for Express 4 → 5 (13 rules)
- [x] Safe auto-fixes: diffs and a `.patch` download
- [x] Open a pull request with the safe fixes (GitHub App)
- [x] Automatic comment and safe-fix commit on upgrade pull requests, with `autofix: false` to opt out
- [x] Daily AI-drafted rules for new major versions, with human approval
- [ ] GitHub sign-in to check write access before opening a PR
- [ ] Next rule packs: Mongoose 6 → 7, React 18 → 19 / Next.js 14 → 15
- [ ] More languages later

---

Built in response to Y Combinator's [Self-Maintaining APIs](https://www.ycombinator.com/rfs) request: a working first step, by [Manoj Pandi](https://github.com/manoj-pandi).
