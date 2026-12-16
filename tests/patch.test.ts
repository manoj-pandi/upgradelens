import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyFixes } from "@/lib/fixes/applyFixes";
import { createCombinedPatch, createFileDiff, type ChangedFile } from "@/lib/fixes/patch";
import { scanFile } from "@/lib/scanner";

const fixFile = (path: string, oldContent: string): ChangedFile => {
  const result = applyFixes(oldContent, scanFile(oldContent, path));
  return { path: path, oldContent: oldContent, newContent: result.newContent };
};

const SERVER = `const express = require("express");\nconst app = express();\napp.del("/x", h);\nmodule.exports = app;\n`;
const ROUTES = `router.get("/a", (req, res) => {\r\n  res.send(404);\r\n});\r\n`; // Windows line endings
const NO_FINAL_NEWLINE = `app.get("/b", (req, res) => res.redirect("/home", 301));`;

describe("createFileDiff", () => {
  it("makes a unified diff with a/ and b/ paths", () => {
    const diff = createFileDiff(fixFile("src/server.js", SERVER));

    expect(diff).toBe(
      [
        "--- a/src/server.js",
        "+++ b/src/server.js",
        "@@ -1,4 +1,4 @@",
        ' const express = require("express");',
        " const app = express();",
        '-app.del("/x", h);',
        '+app.delete("/x", h);',
        " module.exports = app;",
        "",
      ].join("\n"),
    );
  });

  it("returns an empty string when nothing changed", () => {
    expect(createFileDiff({ path: "a.js", oldContent: "x", newContent: "x" })).toBe("");
  });
});

describe("createCombinedPatch", () => {
  it("joins every changed file and leaves out unchanged ones", () => {
    const patch = createCombinedPatch([
      fixFile("server.js", SERVER),
      { path: "same.js", oldContent: "x", newContent: "x" },
      fixFile("routes/a.js", ROUTES),
    ]);

    expect(patch).toContain("--- a/server.js");
    expect(patch).toContain("--- a/routes/a.js");
    expect(patch).not.toContain("same.js");
  });
});

describe("git apply", () => {
  let folder = "";

  afterEach(() => {
    if (folder) rmSync(folder, { recursive: true, force: true });
  });

  const writeRepoFile = (path: string, content: string) => {
    const fullPath = join(folder, path);
    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, content);
  };

  it("applies cleanly with `git apply`, including CRLF files and files without a final newline", () => {
    folder = mkdtempSync(join(tmpdir(), "upgradelens-patch-"));
    const files = [
      fixFile("server.js", SERVER),
      fixFile("routes/a.js", ROUTES),
      fixFile("routes/b.js", NO_FINAL_NEWLINE),
    ];
    for (const file of files) writeRepoFile(file.path, file.oldContent);
    writeRepoFile("upgradelens-express5.patch", createCombinedPatch(files));

    // core.autocrlf=false so git doesn't touch line endings during the test.
    execFileSync("git", ["-c", "core.autocrlf=false", "init", "-q"], { cwd: folder });
    execFileSync("git", ["-c", "core.autocrlf=false", "apply", "upgradelens-express5.patch"], { cwd: folder });

    for (const file of files) {
      expect(file.newContent).not.toBe(file.oldContent);
      expect(readFileSync(join(folder, file.path), "utf8")).toBe(file.newContent);
    }
  });
});
