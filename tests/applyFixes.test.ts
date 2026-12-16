import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyFixes, SKIP_REASONS } from "@/lib/fixes/applyFixes";
import { COMMENT_BETWEEN_ARGS_RISK, RELATIVE_PATH_RISK } from "@/lib/fixes/rules";
import { isAutoFixable } from "@/lib/fixes/safeRules";
import { scanFile, type Finding } from "@/lib/scanner";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

// Scan first, then fix: this uses the scanner's real line/column numbers.
const scanAndFix = (code: string, filename = "app.js") => applyFixes(code, scanFile(code, filename));

const fixed = (code: string, filename = "app.js") => scanAndFix(code, filename).newContent;

const inRoute = (body: string) => `app.get("/x", (req, res) => {\n  ${body}\n});\n`;

describe("safe rules: before -> after", () => {
  it("R1: app.del() -> app.delete()", () => {
    expect(fixed(`app.del("/item/:id", handler);`)).toBe(`app.delete("/item/:id", handler);`);
  });

  it("R1: also on a router", () => {
    const before = `const api = express.Router();\napi.del("/x", h);`;
    expect(fixed(before)).toBe(`const api = express.Router();\napi.delete("/x", h);`);
  });

  it("R2: acceptsCharset / acceptsEncoding / acceptsLanguage get an s", () => {
    expect(fixed(inRoute(`req.acceptsCharset("utf-8");`))).toBe(inRoute(`req.acceptsCharsets("utf-8");`));
    expect(fixed(inRoute(`req.acceptsEncoding("gzip");`))).toBe(inRoute(`req.acceptsEncodings("gzip");`));
    expect(fixed(inRoute(`req.acceptsLanguage("en");`))).toBe(inRoute(`req.acceptsLanguages("en");`));
  });

  it("R4: res.json(obj, status) and res.json(status, obj)", () => {
    expect(fixed(inRoute(`res.json({ ok: false }, 400);`))).toBe(inRoute(`res.status(400).json({ ok: false });`));
    expect(fixed(inRoute(`res.json(400, { ok: false });`))).toBe(inRoute(`res.status(400).json({ ok: false });`));
  });

  it("R5: res.jsonp(obj, status)", () => {
    expect(fixed(inRoute(`res.jsonp(data, 200);`))).toBe(inRoute(`res.status(200).jsonp(data);`));
  });

  it("R6: res.send(body, status) and res.send(status, body)", () => {
    expect(fixed(inRoute(`res.send("Not found", 404);`))).toBe(inRoute(`res.status(404).send("Not found");`));
    expect(fixed(inRoute(`res.send(404, "Not found");`))).toBe(inRoute(`res.status(404).send("Not found");`));
  });

  it("R7: res.send(404) -> res.sendStatus(404)", () => {
    expect(fixed(inRoute(`res.send(404);`))).toBe(inRoute(`res.sendStatus(404);`));
  });

  it("R8: res.redirect(url, status) -> res.redirect(status, url)", () => {
    expect(fixed(inRoute(`res.redirect("/login", 301);`))).toBe(inRoute(`res.redirect(301, "/login");`));
  });

  it("R10: res.sendfile() -> res.sendFile() when the path is clearly absolute", () => {
    expect(fixed(inRoute(`res.sendfile(path.join(__dirname, "a.txt"));`))).toBe(
      inRoute(`res.sendFile(path.join(__dirname, "a.txt"));`),
    );
    expect(fixed(inRoute(`res.sendfile(path.resolve("a.txt"));`))).toBe(inRoute(`res.sendFile(path.resolve("a.txt"));`));
    expect(fixed(inRoute(`res.sendfile("/srv/a.txt");`))).toBe(inRoute(`res.sendFile("/srv/a.txt");`));
    expect(fixed(inRoute("res.sendfile(`${__dirname}/a.txt`);"))).toBe(inRoute("res.sendFile(`${__dirname}/a.txt`);"));
    expect(fixed(inRoute(`res.sendfile(__dirname + "/a.txt");`))).toBe(inRoute(`res.sendFile(__dirname + "/a.txt");`));
    expect(fixed(inRoute(`res.sendfile("a.txt", { root: "public" });`))).toBe(
      inRoute(`res.sendFile("a.txt", { root: "public" });`),
    );
  });

  it("keeps the original text of moved arguments (e.g. hex numbers, comments)", () => {
    expect(fixed(inRoute(`res.json(/* payload */ data, 0x190);`))).toBe(inRoute(`res.status(0x190).json(/* payload */ data);`));
  });

  it("reports which findings were applied", () => {
    const result = scanAndFix(inRoute(`res.send(404);`));
    expect(result.applied.map((f) => f.ruleId)).toEqual(["R7"]);
    expect(result.skipped).toEqual([]);
  });
});

describe("things that must NOT change", () => {
  it("other objects with the same method name", () => {
    const code = `const cache = makeCache();\ncache.del("key");\napp.del("/x", h);\n`;
    expect(fixed(code)).toBe(`const cache = makeCache();\ncache.del("key");\napp.delete("/x", h);\n`);
  });

  it("calls the scanner wasn't sure about (confidence medium)", () => {
    const code = `function helper(res) {\n  res.send(404);\n  res.json({}, 500);\n}\n`;
    const result = scanAndFix(code);

    expect(result.newContent).toBe(code);
    expect(result.applied).toEqual([]);
    expect(result.skipped.map((s) => s.reason)).toEqual([SKIP_REASONS.notSure, SKIP_REASONS.notSure]);
  });

  it("comments and strings that look like the old API", () => {
    const code = inRoute(`// app.del("/x") and res.send(404)\n  const s = "res.json(x, 200)";\n  res.send(404);`);
    const expected = inRoute(`// app.del("/x") and res.send(404)\n  const s = "res.json(x, 200)";\n  res.sendStatus(404);`);
    expect(fixed(code)).toBe(expected);
  });

  it("a status that is not a number literal", () => {
    const code = inRoute(`res.json(obj, code);\n  res.redirect(url, status);\n  res.send(statusCode);`);
    expect(fixed(code)).toBe(code);
  });

  it("res.send(200, 404): both arguments are numbers", () => {
    const code = inRoute(`res.send(200, 404);`);
    // The scanner skips this shape, so we hand the fixer a finding at that spot to test its own guard.
    const finding: Finding = {
      ruleId: "R6",
      file: "app.js",
      line: 2,
      column: 2,
      code: "res.send(200, 404);",
      fix: null,
      message: "",
      confidence: "high",
    };
    const result = applyFixes(code, [finding]);

    expect(result.newContent).toBe(code);
    expect(result.skipped[0].reason).toBe(SKIP_REASONS.wrongShape);
  });

  it("res.sendfile() with a path that may be relative", () => {
    const code = inRoute(`res.sendfile("public/a.txt");\n  res.sendfile(path.join(PUBLIC, "a.txt"));\n  res.sendfile(file);`);
    const result = scanAndFix(code);

    expect(result.newContent).toBe(code);
    expect(result.skipped.map((s) => s.reason)).toEqual([RELATIVE_PATH_RISK, RELATIVE_PATH_RISK, RELATIVE_PATH_RISK]);
  });

  it("unsafe rules: req.param, redirect('back'), route paths, req.query, urlencoded", () => {
    const code = [
      `app.use(express.urlencoded());`,
      `app.get("/files/*", (req, res) => {`,
      `  const id = req.param("id");`,
      `  req.query.page = 1;`,
      `  res.redirect("back");`,
      `});`,
      ``,
    ].join("\n");
    const result = scanAndFix(code);

    expect(result.newContent).toBe(code);
    expect(result.applied).toEqual([]);
    expect(result.skipped.map((s) => s.finding.ruleId).sort()).toEqual(["C1", "C2", "C3", "R3", "R9"]);
    expect(result.skipped.every((s) => s.reason === SKIP_REASONS.notSafe)).toBe(true);
  });

  it("res.status(200).send(400): the scanner isn't sure it's Express, so it needs review", () => {
    const code = inRoute(`res.status(200).send(400);`);
    const result = scanAndFix(code);

    expect(result.newContent).toBe(code);
    expect(result.skipped[0].reason).toBe(SKIP_REASONS.notSure);
  });

  it("a method chain where two calls start at the same spot", () => {
    const code = `app.del("/x", h).get("/y", h2);\n`;
    const result = scanAndFix(code);

    expect(result.newContent).toBe(code);
    expect(result.skipped[0].reason).toBe(SKIP_REASONS.chained);
  });

  it("a comment between the body and the status (it would be deleted)", () => {
    const code = inRoute(`res.json(obj, /* created */ 201);\n  res.send(404 /* gone */, "Not found");\n  res.jsonp(data, // ok\n    200);`);
    const result = scanAndFix(code);

    expect(result.newContent).toBe(code);
    expect(result.skipped.map((s) => s.reason)).toEqual([
      COMMENT_BETWEEN_ARGS_RISK,
      COMMENT_BETWEEN_ARGS_RISK,
      COMMENT_BETWEEN_ARGS_RISK,
    ]);
  });

  it("R8 keeps a comment between the arguments, because it only swaps them", () => {
    expect(fixed(inRoute(`res.redirect("/login", /* moved */ 301);`))).toBe(inRoute(`res.redirect(301, /* moved */ "/login");`));
  });

  it("a parenthesized number like res.send((404))", () => {
    const code = inRoute(`res.send((404));`);
    const result = scanAndFix(code);

    expect(result.newContent).toBe(code);
    expect(result.skipped[0].reason).toBe(SKIP_REASONS.wrongShape);
  });

  it("two fixes that would edit the same text: only the outer one is applied", () => {
    const code = inRoute(`res.redirect(res.redirect("/a", 301), 302);`);
    const result = scanAndFix(code);

    expect(result.newContent).toBe(inRoute(`res.redirect(302, res.redirect("/a", 301));`));
    expect(result.skipped.map((s) => s.reason)).toEqual([SKIP_REASONS.overlaps]);
  });

  it("a finding that points at the wrong place", () => {
    const code = inRoute(`res.send(404);`);
    const finding = { ...scanFile(code, "app.js")[0], line: 1, column: 5 };
    const result = applyFixes(code, [finding]);

    expect(result.newContent).toBe(code);
    expect(result.skipped[0].reason).toBe(SKIP_REASONS.notFound);
  });

  it("a file that can't be parsed is left alone", () => {
    const code = inRoute(`res.send(404);`);
    const findings = scanFile(code, "app.js");
    const result = applyFixes(code + "\nconst = ;", findings);

    expect(result.newContent).toBe(code + "\nconst = ;");
    expect(result.skipped[0].reason).toBe(SKIP_REASONS.fileDidNotParse);
  });
});

describe("formatting is kept", () => {
  it("changes only the fixed lines, keeping comments, quotes, spacing and missing semicolons", () => {
    const before = [
      `// Routes for the shop`,
      `const express = require('express')`,
      `const app = express()`,
      ``,
      `/**`,
      ` * Delete an item.`,
      ` */`,
      `app.del('/item/:id',   (req, res) => {`,
      `    if (!req.params.id)   return res.send( 400 )   // no id`,
      `    res.json(  { deleted:true },201 )`,
      `})`,
      ``,
      `module.exports = app`,
      ``,
    ].join("\n");
    const after = [
      `// Routes for the shop`,
      `const express = require('express')`,
      `const app = express()`,
      ``,
      `/**`,
      ` * Delete an item.`,
      ` */`,
      `app.delete('/item/:id',   (req, res) => {`,
      `    if (!req.params.id)   return res.sendStatus( 400 )   // no id`,
      `    res.status(201).json(  { deleted:true } )`,
      `})`,
      ``,
      `module.exports = app`,
      ``,
    ].join("\n");

    expect(fixed(before)).toBe(after);
  });

  it("a multi-line return in parentheses stays on its lines, with no semicolon added", () => {
    const before = `function notFound(req, res) {\n  return (\n    res.send( 404 )\n  )\n}\napp.get("/x", (req, res) => {\n  return (\n    res.send( 404 )   // gone\n  )\n})\n`;
    const after = `function notFound(req, res) {\n  return (\n    res.send( 404 )\n  )\n}\napp.get("/x", (req, res) => {\n  return (\n    res.sendStatus( 404 )   // gone\n  )\n})\n`;

    expect(fixed(before)).toBe(after);
  });

  it("moves parenthesized arguments with their parentheses", () => {
    expect(fixed(inRoute(`res.json((a || b), 201);`))).toBe(inRoute(`res.status(201).json((a || b));`));
    expect(fixed(inRoute(`res.redirect((base + "/x"), 302);`))).toBe(inRoute(`res.redirect(302, (base + "/x"));`));
  });

  it("keeps a multi-line body exactly as it was", () => {
    const before = inRoute(`res.json({\n      id: 1,   // the id\n      tags: ['a', 'b'],\n    },\n    201,\n  );`);
    const after = inRoute(`res.status(201).json({\n      id: 1,   // the id\n      tags: ['a', 'b'],\n    },\n  );`);
    expect(fixed(before)).toBe(after);
  });

  it("keeps Windows line endings", () => {
    const before = `// hi\r\napp.get("/x", (req, res) => {\r\n  res.send(404);\r\n  res.json({\r\n    a: 1,\r\n  }, 201);\r\n});\r\n`;
    const after = `// hi\r\napp.get("/x", (req, res) => {\r\n  res.sendStatus(404);\r\n  res.status(201).json({\r\n    a: 1,\r\n  });\r\n});\r\n`;

    expect(fixed(before)).toBe(after);
  });
});

describe("TypeScript and JSX files", () => {
  it("fixes a .ts file with types", () => {
    const before = `import express, { Request, Response } from "express";\nconst app = express();\napp.get("/x", (req: Request, res: Response): void => {\n  res.json({ id: 1 } as Item, 201);\n});\n`;
    const after = `import express, { Request, Response } from "express";\nconst app = express();\napp.get("/x", (req: Request, res: Response): void => {\n  res.status(201).json({ id: 1 } as Item);\n});\n`;
    expect(fixed(before, "server.ts")).toBe(after);
  });

  it("fixes a .tsx file with JSX", () => {
    const before = `app.get("/x", (req, res) => {\n  const page = <Page title="Hi" />;\n  res.send(render(page), 200);\n});\n`;
    const after = `app.get("/x", (req, res) => {\n  const page = <Page title="Hi" />;\n  res.status(200).send(render(page));\n});\n`;
    expect(fixed(before, "server.tsx")).toBe(after);
  });
});

describe("the Express 4 fixture", () => {
  it("after fixing, only the findings that need review are left", () => {
    const code = fixture("express4-app.js");
    const findings = scanFile(code, "express4-app.js");
    const result = applyFixes(code, findings);

    // Every safe finding is fixed (R10's "/a.txt" is an absolute path, so it counts too).
    const safeIds = findings.filter(isAutoFixable).map((f) => f.ruleId);
    expect(result.applied.map((f) => f.ruleId)).toEqual(safeIds);

    const leftOver = scanFile(result.newContent, "express4-app.js").map((f) => f.ruleId);
    expect(leftOver).toEqual(["C3", "R3", "C2", "C1", "R9", "C1"]);
  });
});
