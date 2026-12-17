<div align="center">

# 🔍 UpgradeLens

### See what breaks **before** you upgrade.

Paste a public GitHub repo. UpgradeLens points to **every line that breaks when you upgrade from Express 4 to Express 5**, fixes the safe ones for you (as diffs or one .patch file), and explains the rest.

It only **reads** the code and never runs it.

[**🚀 Live demo**](https://upgradelens.vercel.app/) &nbsp;·&nbsp; [How it works](#-how-it-works) &nbsp;·&nbsp; [What it detects](#-what-it-detects) &nbsp;·&nbsp; [Run it locally](#-run-it-locally)

![Version](https://img.shields.io/badge/version-0.1.0-blue)
![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![Tests](https://img.shields.io/badge/tests-99_passing-brightgreen?logo=vitest&logoColor=white)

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
  report/[id]/             Report page (server component, cached) + loading / error / not-found
components/                UI: Header, Hero, ScanForm, ThemeToggle...
  report/                  SummaryCards, ReportFilters, ReportView, FileGroup, FindingCard...
lib/
  scanner.ts               ⭐ The core: parse one file and run all 13 rules
  github.ts                Latest commit, file list, file download, friendly errors
  scanRepo.ts              Glue: download files 8 at a time and scan each one
  mapLimit.ts              Run async jobs with a maximum number running at once
  reports.ts               Find / save / read reports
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
  - Counts are stored in MongoDB, so they work across serverless instances.
  - The records delete themselves after an hour (a TTL index).
  - IPs are stored only as **one-way hashes**.
- **Fails fast and clearly.** When GitHub's rate limit is hit, the user gets a clear message right away instead of waiting. Error details are logged on the server and never shown to users.
- **Partial failures don't break a scan.** A file that can't be downloaded or parsed is listed as "skipped" instead of failing the whole scan.

---

## 🧪 Testing

```bash
npm test          # 99 unit tests: rules, GitHub, scan pipeline, API route, rate limit, validation
npm run test:db   # integration tests against a real MongoDB (reads .env)
```

The scanner is checked against two sample apps:
- [`tests/fixtures/express4-app.js`](tests/fixtures/express4-app.js) must give **exactly 14 findings**, in the right order.
- [`tests/fixtures/express5-clean.js`](tests/fixtures/express5-clean.js), an already-migrated app, must give **zero findings**.

Every rule also has a "matches" test and a "doesn't match" test.

---

## 🚀 Run it locally

**Requirements:** Node.js 20+, a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster, and a [GitHub token](https://github.com/settings/personal-access-tokens) (fine-grained, *public repositories, read-only*, no extra permissions).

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
| Repos | Public only |

Like any tool that reads code without running it, UpgradeLens can't follow values that are only known at runtime. For example, `res.send(code)` where `code` is a variable isn't flagged. Always run your tests after upgrading.

---

## 🗺️ Roadmap

- [x] **Safe auto-fixes:** before/after diffs and a .patch download
- [ ] **Pull requests:** open a PR with the fixes applied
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
