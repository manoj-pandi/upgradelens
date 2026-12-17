<div align="center">

# 🔍 UpgradeLens

### See what breaks **before** you upgrade.

Paste a public GitHub repo. UpgradeLens points to **every line that breaks when you upgrade from Express 4 to Express 5**, fixes the safe ones for you (as diffs or one .patch file), and explains the rest.

Scanning needs no permission and never runs your code. Opening a pull request with the fixes is optional and goes through the UpgradeLens GitHub App. It only fixes safe rules, never pushes to your default branch, and you always review and merge it yourself.

[**🚀 Live demo**](https://upgradelens.vercel.app/) &nbsp;·&nbsp; [How it works](#-how-it-works) &nbsp;·&nbsp; [What it detects](#-what-it-detects) &nbsp;·&nbsp; [Run it locally](#-run-it-locally)

![Version](https://img.shields.io/badge/version-0.1.0-blue)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![Tests](https://img.shields.io/badge/tests-230_passing-brightgreen?logo=vitest&logoColor=white)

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
- **Testing.** 99 tests with fakes for GitHub and the database, plus fixture files that pin exact scanner output.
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
  api/github/              GitHub App: install check and the post-install redirect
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
  scanLimit.ts             Per-visitor limit on new scans
  validation.ts            Shared zod schemas
  models/                  Mongoose models: Report, ScanAttempt
tests/                     Vitest tests + fixtures
examples/express4-shop/    A small Express 4 app used by the "Try an example" button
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
- **Fails fast and clearly.** When GitHub's rate limit is hit, the user gets a clear message right away instead of waiting. Error details are logged on the server and never shown to users.
- **Partial failures don't break a scan.** A file that can't be downloaded or parsed is listed as "skipped" instead of failing the whole scan.

> **Security note:** once the app is installed on a repo, any visitor can request one PR per commit for that repo. The PR only contains safe fixes on its own branch, and the owner always reviews and merges it. Signing in with GitHub to check that the visitor has write access is a planned improvement.

---

## 🧪 Testing

```bash
npm test          # 230 unit tests: rules, fix engine, PR flow, GitHub, API routes, rate limits, validation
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
| Repos | Public only |

Like any tool that reads code without running it, UpgradeLens can't follow values that are only known at runtime. For example, `res.send(code)` where `code` is a variable isn't flagged. Always run your tests after upgrading.

---

## 🗺️ Roadmap

- [x] **Safe auto-fixes:** before/after diffs and a .patch download
- [x] **Pull requests:** open a PR with the safe fixes applied
- [ ] **GitHub sign-in:** check that the visitor has write access before opening a PR
- [ ] **More upgrades:** other popular packages beyond Express
- [ ] **AI-assisted rules:** draft new rules from a package's migration guide, then review them by hand

---

## 📌 Version history

| Version | Date | Highlights |
| --- | --- | --- |
| **0.1.0** | Nov 2026 | First release: 13 Express 4 → 5 rules, report page with filters, commit-based caching, light/dark themes, per-visitor scan limit |

---

## 👤 Author

**Manoj Pandi**: [GitHub @manoj-pandi](https://github.com/manoj-pandi)

If you find this useful, a ⭐ on the repo is appreciated!
