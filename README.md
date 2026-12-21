<div align="center">

# 🔍 UpgradeLens

### See what breaks **before** you upgrade.

Paste a public GitHub repo. UpgradeLens points to **every line that breaks when you upgrade from Express 4 to Express 5**, fixes the safe ones for you (as diffs or one .patch file), and explains the rest.

Scanning needs no permission and never runs your code. Opening a pull request with the fixes is optional and goes through the UpgradeLens GitHub App. It only fixes safe rules, never pushes to your default branch, and you always review and merge it yourself.

Once the app is installed, it also checks pull requests on its own: a PR that upgrades Express to version 5 gets one comment with the results and, when it comes from a branch in the same repo, one commit with the safe fixes. Add `autofix: false` to `.github/upgradelens.yml` to get the comment only.

[**🚀 Live demo**](https://upgradelens.vercel.app/) &nbsp;·&nbsp; [How it works](#-how-it-works) &nbsp;·&nbsp; [What it detects](#-what-it-detects) &nbsp;·&nbsp; [Run it locally](#-run-it-locally)

![Version](https://img.shields.io/badge/version-0.1.0-blue)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![Tests](https://img.shields.io/badge/tests-367_passing-brightgreen?logo=vitest&logoColor=white)

</div>

<!-- Screenshots: add them to docs/screenshots/ and remove this comment. -->
<!--
<p align="center">
  <img src="docs/screenshots/report-light.png" alt="UpgradeLens report in light mode" width="49%" />
  <img src="docs/screenshots/report-dark.png" alt="UpgradeLens report in dark mode" width="49%" />
</p>
-->

---

## 💡 The problem

Express 5 is the first major Express release in about ten years. Upgrading sounds easy, but some changes **crash your app**, and others **quietly change how it behaves, with no error at all**:

```js
res.send(200);          // Express 4: sends status 200.    Express 5: removed (crashes)
req.query.page = 1;     // Express 4: works.                Express 5: the change is silently lost
app.get("/files/*", h); // Express 4: matches any file.     Express 5: throws at startup
```

To find these by hand, you'd read the migration guide and then search the whole codebase. UpgradeLens does that for you in seconds, and gives you a **report you can read before you change anything**.

> Idea from Y Combinator's [Requests for Startups: "Self-Maintaining APIs"](https://www.ycombinator.com/rfs).

---

## ✨ Features

| | |
| --- | --- |
| 🎯 **Exact lines** | Every finding links to the exact line on GitHub, pinned to the scanned commit |
| 🛠️ **Copy-ready fixes** | Each fix uses your own variable names (`response.redirect(request.get('Referrer') \|\| '/')`), with one-click copy |
| 🔧 **Safe auto-fixes** | Simple, safe changes are fixed automatically. Review each one as a diff, or download all of them as one .patch for `git apply`. Risky changes are only suggested, never applied |
| 🧠 **Reads code like a compiler** | Uses an AST, not text search, so code in comments and strings never causes false alarms |
| 🔀 **Pull request with fixes** | One click opens a PR with the safe fixes on a new `upgradelens/express-5-<sha>` branch, with every remaining finding listed for review. Needs the GitHub App on the repo |
| 🤖 **Checks upgrade PRs on its own** | When a pull request upgrades Express to version 5, the GitHub App comments with the results and pushes one commit with the safe fixes to that PR's branch. Can be turned off per repo |
| 🔒 **Safe by design** | The scanned code is parsed, never run |
| 🎚️ **Confidence levels** | **High** when the object is clearly Express's `req`/`res` (a real route handler parameter), **Medium** when it should be checked by hand |
| ⚡ **Instant repeat visits** | Reports are cached by commit, so the same commit is never scanned twice |
| 🔎 **Filters** | Filter by "App crashes" vs "Silent bugs", by rule, or by file name |
| 🌗 **Light, dark & system themes** | No flash of the wrong theme on page load |
| ♿ **Accessible** | Labelled inputs, keyboard-friendly controls, screen-reader announcements, 44px touch targets |
| 📂 **Folder scans** | Scan the whole repo or just one folder, such as `src/` in a monorepo |

---

## 🎓 What this project demonstrates

- **Compiler-style code analysis.** Turns source code into an AST with Babel, walks the tree, and matches patterns based on context. For example, it tells whether `res` is really a route handler's parameter.
- **A full-stack production flow.** Covers input validation, an external API, a database, caching and error handling from start to finish, not just the UI.
- **Working within API limits.** Fetches with a concurrency limit, fails fast on GitHub's rate limit, and protects the shared token with a per-visitor scan limit.
- **Data correctness.** Uses commit-pinned reports, a unique index, and handles two scans of the same commit at the same moment (the duplicate-key race).
- **Testing.** 367 tests with fakes for GitHub and the database, plus fixture files that pin exact scanner output.
- **Security habits.** Secrets stay on the server, every input is validated, the scanned code never runs, and IPs are stored only as hashes.
- **Polished UX.** Theme support with no flash on load, accessible forms and filters, loading/error/not-found states, and a responsive layout.

---

## 🧭 How it works

```mermaid
flowchart LR
    A[Paste repo URL] --> B{Valid input?<br/>zod}
    B -- no --> X[Show a clear error]
    B -- yes --> C[Find the latest commit<br/>GitHub API]
    C --> D{Already scanned<br/>this commit?}
    D -- yes --> R[Open the saved report]
    D -- no --> L{Under 5 new<br/>scans this hour?}
    L -- no --> X
    L -- yes --> E[List code files<br/>1 request]
    E --> F[Download 8 at a time]
    F --> G[Parse each file into an AST<br/>Babel]
    G --> H[Run the 13 rules]
    H --> I[(Save report<br/>MongoDB)]
    I --> R
```

1. **Validate.** The browser and the server share **one** zod schema, so they never disagree.
2. **Pin the commit.** Reports are tied to an exact commit sha, so line numbers always match the code.
3. **Check the cache.** A unique index on `owner + repo + sha + folder` guarantees one report per commit, even if two people scan at the same moment.
4. **Download carefully.** One request lists every file, then files download 8 at a time. Minified files, `node_modules`, build output and files over 200 KB are skipped.
5. **Scan.** Babel turns each file into a syntax tree, and each rule looks for a specific pattern in that tree.
6. **Report.** Findings are grouped by file, with a summary, filters, and a link to every line.
7. **Fixes.** `/api/fixes` re-reads only the affected files at the scanned commit, applies safe fixes as exact text edits, re-parses each file to make sure it's still valid, and caches the diffs per commit and fix-engine version.
8. **Pull request (optional).** `/api/fix/pr` checks with GitHub that the app is installed, recomputes the fixes on the server, creates a branch at the scanned commit, commits only to that new branch (and only if it still points at the scanned commit), then opens a PR into the default branch.
9. **Pull request webhook (optional).** `/api/github/webhook` checks GitHub's signature, makes sure each event and each commit is handled only once, answers GitHub right away and does the work in the background: see the next section.

---

## 🤖 Automatic checks on pull requests

This part only runs on repos where the UpgradeLens GitHub App is installed.

**What starts it.** A pull request is opened, reopened or gets a new commit, **and** the `package.json` in the repo's root folder changes Express from a version below 5 to version 5 or newer. Version ranges like `^4.21.2` and `~5.1.0` are understood. Ranges that can't be read (`*`, `latest`, git URLs) don't count as an upgrade. A `package.json` in a subfolder (for example in a monorepo) is not checked.

**What it does:**
1. It scans the PR's newest commit, the same way as the website does.
2. It leaves **one comment** on the PR with the version change, the counts and a link to the full report. Each new commit updates that same comment instead of adding another one.
3. If the PR comes from a branch **in the same public repo**, it pushes **one commit** with the safe fixes to that PR's branch. The comment then says "✅ Pushed 1 commit with N fixes" and lists everything that still needs your review.

**What it never does:**
- It never pushes to the default branch, and only ever pushes safe fixes.
- It never overwrites anyone's work. The commit only goes in if the branch still points at the commit that was scanned. If you pushed in the meantime, nothing is pushed and the comment says so.
- Pull requests from **forks** only get a comment. Pull requests in **private repos** only get a short comment saying they were skipped.
- It never reacts to its own commit, so it can't loop.

**Turning auto-fixes off.** Add this file to your repo as `.github/upgradelens.yml`:

```yaml
autofix: false
```

UpgradeLens then only comments, and the comment explains how to turn fixes back on (`autofix: true`, or delete the line). The file is read at the PR's newest commit. Without the file, auto-fixes are on. If the file isn't valid (for example a typo like `autofx`), the default is used and the comment says so. If GitHub can't read the file, nothing is pushed that time, to be safe.

**Dependabot pull requests.** GitHub's docs say that by default [Dependabot stops rebasing a pull request once extra commits have been pushed to it](https://docs.github.com/en/code-security/dependabot/working-with-dependabot/managing-pull-requests-for-dependency-updates). So after UpgradeLens pushes its fixes to a Dependabot PR, Dependabot no longer rebases that PR by itself. You can update the branch yourself instead. Commenting `@dependabot recreate` [recreates the PR, "overwriting any edits that have been made to the pull request"](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-pull-request-comment-commands). That new commit is then checked again like any other. If you'd rather leave Dependabot's PRs alone, use `autofix: false`.

---

## 🆕 How new versions are handled

The scanner's rules are written and tested by hand. To notice when they need updating, a daily job watches npm and drafts new rules for a person to check.

1. **Watch.** Once a day, a GitHub Actions workflow ([`watch-versions.yml`](.github/workflows/watch-versions.yml)) asks npm whether a package in [`watched.json`](watched.json) has a new **major** version. Minor, patch and prerelease versions are ignored. Today it only watches Express.
2. **Collect public information.** For a new major, it reads the GitHub release notes since the previous major, and compares the names declared in the published type definitions (`.d.ts` files). Nothing from anyone's repo is ever used.
3. **Draft.** It sends that text to Google Gemini (free tier) and asks for draft rules as JSON. The answer is checked against a strict schema, and any rule that cites a source we didn't send is dropped. A draft is **data only**: it is never run, and the scanner never reads it.
4. **Ask a person.** It opens a pull request with the draft (`rules/drafts/<package>-<version>.json` plus a readable `.md` summary), the sources it used, and a review checklist.
5. **A human decides.** Merging the PR only records the draft. Each rule worth keeping is then written by hand, with scanner code and tests, like every other rule.

So this **drafts** rules automatically. It doesn't add them: a person still checks every rule against its sources.

How good are the drafts? For Express 4 → 5, the draft matched 12 of our 13 hand-written rules by name. The 13th is route path syntax, which can only be compared by hand. Run `npm run watch:compare -- rules/drafts/<file>.json` to compare a draft yourself.

---

## 📋 What it detects

All rules are written by hand from the [official Express 5 migration guide](https://expressjs.com/en/guide/migrating-5).

### 💥 Removed APIs: the app crashes

| Rule | Old code | Fix |
| :---: | --- | --- |
| R1 | `app.del()` | `app.delete()` |
| R2 | `req.acceptsCharset()` & co. | `req.acceptsCharsets()` (now plural) |
| R3 | `req.param(name)` | `req.params` / `req.body` / `req.query` |
| R4 | `res.json(obj, status)` | `res.status(status).json(obj)` |
| R5 | `res.jsonp(obj, status)` | `res.status(status).jsonp(obj)` |
| R6 | `res.send(body, status)` | `res.status(status).send(body)` |
| R7 | `res.send(status)` | `res.sendStatus(status)` |
| R8 | `res.redirect(url, status)` | `res.redirect(status, url)` |
| R9 | `res.redirect('back')` | `res.redirect(req.get('Referrer') \|\| '/')` |
| R10 | `res.sendfile()` | `res.sendFile()` |

### 🐛 Behavior changes: silent bugs, no codemod

| Rule | Old code | What changed |
| :---: | --- | --- |
| C1 | `'/files/*'`, `'/:id?'`, `'/:id(\\d+)'` | New route path syntax: `'/files/*splat'`, `'{/:id}'` |
| C2 | `req.query.page = 1` | `req.query` is re-read from the URL every time, so the change is lost |
| C3 | `express.urlencoded()` | Default changed to `extended: false`, so nested form fields stop working |

> **How is this different from the official Express codemods?** Codemods change your code right away. UpgradeLens gives you a **report first**, so you can plan the upgrade. It also catches the **silent behavior changes (C1–C3)**, which have no codemod.

---

## 🧱 Tech stack

| Layer | Tools |
| --- | --- |
| **Framework** | Next.js 16 (App Router, Cache Components, partial prerendering), React 19 |
| **Language** | TypeScript (strict, no `any`) |
| **Styling** | Tailwind CSS 4 with theme tokens, `next-themes` |
| **Code analysis** | `@babel/parser` + `@babel/traverse` + `@babel/types` (Babel 8) |
| **GitHub** | `octokit` (REST API) |
| **Database** | MongoDB Atlas + Mongoose |
| **Validation** | zod 4 (shared by client and server) |
| **Testing** | Vitest |
| **Hosting** | Vercel |

---

## 🏗️ Project structure

```text
app/
  page.tsx                 Home page
  api/scan/route.ts        POST /api/scan: validate → cache → limit → scan → save
  api/fixes/route.ts       POST /api/fixes: safe auto-fixes for a scanned commit
  api/fix/pr/route.ts      POST /api/fix/pr: open a PR with the safe fixes
  api/github/              GitHub App: install check, post-install redirect, pull request webhook
  report/[id]/             Report page (server component, cached) + loading / error / not-found
components/                UI: Header, Hero, ScanForm, ThemeToggle...
  report/                  SummaryCards, ReportFilters, ReportView, FileGroup, FindingCard...
lib/
  scanner.ts               ⭐ The core: parse one file and run all 13 rules
  github.ts                Latest commit, file list, file download, friendly errors
  scanRepo.ts              Glue: download files 8 at a time and scan each one
  mapLimit.ts              Run async jobs with a maximum number running at once
  reports.ts               Find / save / read reports
  fixes/                   Fix engine: text edits, diffs, .patch, PR title and body
  githubApp.ts             The GitHub App (installation check, install link)
  openFixPr.ts             Branch → commit → pull request, with friendly errors
  commitFiles.ts           One commit via GraphQL createCommitOnBranch (shared helper)
  webhook/                 Pull request webhook: payload, upgrade check, settings file, comment, push
  scanLimit.ts             Per-visitor limit on new scans
  validation.ts            Shared zod schemas
  models/                  Mongoose models: Report, ScanAttempt, WebhookDelivery, WebhookRun
tests/                     Vitest tests + fixtures
examples/express4-shop/    A small Express 4 app used by the "Try an example" button
scripts/watch/             Version watcher: npm check, sources, Gemini draft, compare (run with tsx)
rules/drafts/              AI-drafted rules waiting for review (data only, never used by the scanner)
watched.json               Packages the version watcher follows
.github/workflows/         The daily version watcher
```

---

## 🛡️ Security & reliability

- **Never runs scanned code.** It only parses it into a syntax tree.
- **Secrets stay on the server.** `GITHUB_TOKEN` and `MONGODB_URI` are only read by server code and never sent to the browser.
- **Validates everything.** The same zod schema runs in the browser and on the server, and the folder input rejects `..` and leading `/`.
- **Rate limiting:**
  - Each visitor can start **5 new scans per hour**. Saved reports always open freely.
  - Each visitor can try to open **5 pull requests per hour**.
  - Counts are stored in MongoDB, so they work across serverless instances.
  - The records delete themselves after an hour (a TTL index).
  - IPs are stored only as **one-way hashes**.
- **Pull requests only through the GitHub App, with the smallest permissions.** The app asks for **Contents** and **Pull requests** (plus GitHub's required read-only Metadata). It only commits to its own new branch, never to the default branch, and only safe fixes. The owner always reviews and merges.
- **Nothing from the browser is trusted.** The server re-reads every file from GitHub at the scanned commit, asks GitHub whether the app is installed, and never uses an installation id sent by the browser. Private repos are refused.
- **Never overwrites work.** One PR per commit: an existing PR (open, closed or merged) is shown again instead of a new one. If the branch already exists without a PR, nothing is changed. The commit only happens if the new branch still points at the scanned commit.
- **Webhook safety:**
  - Every webhook's `X-Hub-Signature-256` is checked against `GH_WEBHOOK_SECRET` before anything else. A wrong signature gets a 401 and nothing happens.
  - Each delivery and each PR commit is saved in MongoDB **before** any work starts, with a unique index, so a redelivery or a duplicate event never runs twice.
  - Events from its own bot and commits it pushed itself are ignored, so it can't loop.
  - At most **20 runs per installation per hour**.
  - Logs only contain short messages: never tokens or file contents.
- **AI only sees public data.** The version watcher sends Gemini only npm, GitHub release notes and published type definitions, never anyone's code. Its answer is parsed as JSON and checked with zod, never run, and drafts are never used by the scanner. `GEMINI_API_KEY` is a GitHub Actions secret and never logged.
- **Fails fast and clearly.** When GitHub's rate limit is hit, the user gets a clear message right away instead of waiting. Error details are logged on the server and never shown to users.
- **Partial failures don't break a scan.** A file that can't be downloaded or parsed is listed as "skipped" instead of failing the whole scan.

> **Security note:** once the app is installed on a repo, any visitor can request one PR per commit for that repo. The PR only contains safe fixes on its own branch, and the owner always reviews and merges it. Signing in with GitHub to check that the visitor has write access is a planned improvement.

---

## 🧪 Testing

```bash
npm test          # 367 unit tests: rules, fix engine, PR flow, webhook, version watcher, GitHub, API routes, rate limits, validation
npm run test:db   # integration tests against a real MongoDB (reads .env)
```

The scanner is checked against two sample apps:
- [`tests/fixtures/express4-app.js`](tests/fixtures/express4-app.js) must give **exactly 14 findings**, in the right order.
- [`tests/fixtures/express5-clean.js`](tests/fixtures/express5-clean.js), an already-migrated app, must give **zero findings**.

Every rule also has a "matches" test and a "doesn't match" test.

---

## 🚀 Run it locally

**Requirements:** Node.js 20+, a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster, and a [GitHub token](https://github.com/settings/personal-access-tokens) (fine-grained, *public repositories, read-only*, no extra permissions). This token only reads public code. Pull requests are opened by the GitHub App instead (optional, see below).

```bash
git clone https://github.com/manoj-pandi/upgradelens.git
cd upgradelens
npm install
```

Create a `.env` file in the project root. Never commit it:

```bash
GITHUB_TOKEN=github_pat_...
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/upgradelens
```

```bash
npm run dev       # http://localhost:3000
```

**Optional: "Open PR with fixes".** Create your own GitHub App with **Contents: read and write** and **Pull requests: read and write**, set its Setup URL to `http://localhost:3000/api/github/setup`, and add its values (see [`.env.example`](.env.example)):

```bash
GH_APP_ID=123456
GH_PRIVATE_KEY="-----BEGIN RSA PRIVATE KEY-----\n...\n-----END RSA PRIVATE KEY-----\n"
GH_APP_SLUG=your-app-name
```

Without these, everything else works and the PR button is simply hidden.

**Optional: the pull request webhook.** In your GitHub App's settings:
1. Under **Webhook**, tick **Active** and set a **Webhook secret**. Generate one with:
   `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
2. Add the same value to `.env`:
   ```bash
   GH_WEBHOOK_SECRET=your-random-secret
   ```
3. Under **Permissions & events**, subscribe to the **Pull request** event.
4. GitHub can't reach `localhost`, so forward webhooks with [smee.io](https://smee.io) (free). Open https://smee.io/new, use that channel URL as the app's **Webhook URL**, and run:
   ```bash
   npx smee-client --url https://smee.io/<your-channel> --target http://localhost:3000/api/github/webhook
   ```
5. Open a PR in a test repo that changes `express` from `^4` to `^5` in the root `package.json`. To send an event again, use **Advanced → Recent Deliveries → Redeliver** in the app's settings (a redelivery of the same event is ignored on purpose).

In production, the webhook URL is `https://<your-domain>/api/github/webhook`.

**Optional: the version watcher.** It needs a free [Gemini API key](https://aistudio.google.com/apikey) in `.env` or `.env.local` as `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`, default `gemini-helium`). In PowerShell, quote the `--`:

```bash
npm run watch:check -- --dry-run                      # any new major versions?
npm run watch:draft -- --version 5.0.0 --dry-run      # draft rules for a published version, write nothing
npm run watch:compare -- rules/drafts/express-5.0.0.json
```

Other commands: `npm run lint`, `npx tsc --noEmit`, `npm run build`.

---

## 📏 Limits (v0.1)

| | |
| --- | --- |
| Supported upgrade | Express 4 → 5 |
| File types | `.js .jsx .mjs .cjs .ts .tsx .mts .cts` |
| Max files per scan | 400 |
| Max file size | 200 KB |
| New scans per visitor | 5 per hour |
| Pull requests per visitor | 5 per hour, one per commit |
| Automatic PR checks | 20 per installation per hour, root `package.json` only |
| Repos | Public only |

Like any tool that reads code without running it, UpgradeLens can't follow values that are only known at runtime. For example, `res.send(code)` where `code` is a variable isn't flagged. Always run your tests after upgrading.

---

## 🗺️ Roadmap

- [x] **Safe auto-fixes:** before/after diffs and a .patch download
- [x] **Pull requests:** open a PR with the safe fixes applied
- [x] **Automatic PR checks:** comment on PRs that upgrade Express and push the safe fixes (with an opt-out)
- [ ] **GitHub sign-in:** check that the visitor has write access before opening a PR
- [ ] **More upgrades:** other popular packages beyond Express
- [x] **AI-drafted rules:** a daily job drafts rules for new major versions from public release notes and opens a PR. A person still reviews and writes each real rule

---

## 📌 Version history

| Version | Date | Highlights |
| --- | --- | --- |
| **0.1.0** | Nov 2026 | First release: 13 Express 4 → 5 rules, report page with filters, commit-based caching, light/dark themes, per-visitor scan limit |

---

## 👤 Author

**Manoj Pandi**: [GitHub @manoj-pandi](https://github.com/manoj-pandi)

If you find this useful, a ⭐ on the repo is appreciated!
