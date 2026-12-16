import { parse } from "@babel/parser";
import traverse from "@babel/traverse";
import type * as t from "@babel/types";
import { describe, expect, it } from "vitest";
import { applyFixes, parseForFixing } from "@/lib/fixes/applyFixes";
import { isAutoFixable } from "@/lib/fixes/safeRules";
import { getParserPlugins, scanFile } from "@/lib/scanner";

// The fix engine finds the flagged code by line + column. It parses with slightly
// different options than the scanner (no errorRecovery, parenthesized expressions),
// so these tests prove both still report the same call positions.

const callPositions = (ast: t.File): string[] => {
  const positions: string[] = [];
  traverse(ast, {
    CallExpression(path) {
      const start = path.node.loc?.start;
      if (start) positions.push(`${start.line}:${start.column}`);
    },
  });
  return positions;
};

// Same parse options as lib/scanner.ts.
const scannerCallPositions = (code: string, filename: string): string[] => {
  return callPositions(parse(code, { sourceType: "unambiguous", errorRecovery: true, plugins: getParserPlugins(filename) }));
};

const fixerCallPositions = (code: string, filename: string): string[] => {
  return callPositions(parseForFixing(code, filename));
};

const JS = `const express = require("express");
const app = express();
app.del("/x", (req, res) => res.send(200));
app.get("/y", (req, res) => {
  if (req.acceptsLanguage("en")) res.json({ a: [1, 2] }, 201);
  res.redirect("/home", 301);
});
`;

const JSX = `const app = express();
app.get("/page", (req, res) => {
  const html = <Layout><h1 className="t">{title()}</h1></Layout>;
  res.send(render(html), 200);
  res.send(404);
});
`;

const TS = `import express, { type Request, type Response } from "express";
interface Item { id: number }
enum Code { Ok = 200 }
const app = express();
app.get("/t", async (req: Request, res: Response): Promise<void> => {
  const items = await load<Item[]>(req.query as Record<string, string>);
  res.jsonp(items satisfies Item[], 200);
  res.redirect(\`/items/\${items[0]!.id}\`, 302);
});
`;

const TSX = `const app = express();
const Card = <T,>(props: { item: T }) => <div>{String(props.item)}</div>;
app.get("/c", (req: any, res: any) => {
  res.send(renderToString(<Card item={1} />), 201);
  req.acceptsCharset("utf-8");
});
`;

const CRLF = JS.replace(/\n/g, "\r\n");

const SAMPLES = [
  { name: ".js", filename: "app.js", code: JS },
  { name: ".jsx", filename: "app.jsx", code: JSX },
  { name: ".ts", filename: "app.ts", code: TS },
  { name: ".tsx", filename: "app.tsx", code: TSX },
  { name: ".js with Windows line endings (CRLF)", filename: "app.js", code: CRLF },
];

describe("fixer positions match the scanner", () => {
  for (const sample of SAMPLES) {
    it(`same call positions in ${sample.name}`, () => {
      const fromScanner = scannerCallPositions(sample.code, sample.filename);
      expect(fromScanner.length).toBeGreaterThan(3);
      expect(fixerCallPositions(sample.code, sample.filename)).toEqual(fromScanner);
    });

    it(`every safe finding is found and fixed in ${sample.name}`, () => {
      const findings = scanFile(sample.code, sample.filename);
      const safe = findings.filter(isAutoFixable);
      expect(safe.length).toBeGreaterThan(0);

      const result = applyFixes(sample.code, findings);
      expect(result.applied).toEqual(safe);
    });
  }

  it("keeps CRLF on every line of a fixed CRLF file", () => {
    const result = applyFixes(CRLF, scanFile(CRLF, "app.js"));
    const lineEndings = result.newContent.match(/\r?\n/g) ?? [];

    expect(result.applied.length).toBeGreaterThan(0);
    expect(lineEndings.every((ending) => ending === "\r\n")).toBe(true);
  });
});
