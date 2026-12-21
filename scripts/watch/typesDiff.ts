import semver from "semver";
import ts from "typescript";
import { z } from "zod";
import { fetchVersions, fetchWithTimeout, newestStable, type FetchLike } from "./checkVersions";
import type { SourceText } from "./releaseNotes";

// Compares the names declared in a published .d.ts file between two versions, for example
// "Request.param" is in @types/express-serve-static-core 4.x but not in 5.x.
// Files come from jsDelivr, a free public mirror of npm packages.

const CDN_URL = "https://cdn.jsdelivr.net/npm";
const MAX_LISTED_NAMES = 300; // per list, so one huge diff can't crowd out the release notes

const getText = async (url: string, fetchFn: FetchLike): Promise<string> => {
  const response = await fetchWithTimeout(url, fetchFn);
  if (!response.ok) throw new Error(`${url} answered ${response.status}.`);
  return response.text();
};

const memberName = (member: ts.TypeElement | ts.ClassElement): string | null => {
  if (!member.name) return null;
  if (ts.isIdentifier(member.name) || ts.isStringLiteral(member.name)) return member.name.text;
  return null;
};

const collectNames = (statements: readonly ts.Statement[], prefix: string, names: Set<string>) => {
  for (const statement of statements) {
    if (ts.isModuleDeclaration(statement)) {
      // A namespace or `declare module`: its contents get "Name." in front.
      const name = statement.name.text;
      names.add(`${prefix}${name}`);
      if (statement.body && ts.isModuleBlock(statement.body)) {
        collectNames(statement.body.statements, `${prefix}${name}.`, names);
      }
    } else if (ts.isInterfaceDeclaration(statement) || ts.isClassDeclaration(statement)) {
      const name = statement.name?.text;
      if (!name) continue;
      names.add(`${prefix}${name}`);
      // Methods and properties, e.g. "Request.param". Overloads give the same name, the Set keeps one.
      for (const member of statement.members) {
        const memberText = memberName(member);
        if (memberText) names.add(`${prefix}${name}.${memberText}`);
      }
    } else if (ts.isFunctionDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isEnumDeclaration(statement)) {
      if (statement.name) names.add(`${prefix}${statement.name.text}`);
    } else if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name)) names.add(`${prefix}${declaration.name.text}`);
      }
    }
  }
};

// Every name a .d.ts file declares. The file is only parsed, never run.
export const declaredNames = (code: string): Set<string> => {
  const file = ts.createSourceFile("types.d.ts", code, ts.ScriptTarget.Latest, false);
  const names = new Set<string>();
  collectNames(file.statements, "", names);
  return names;
};

export const diffNames = (oldNames: Set<string>, newNames: Set<string>) => {
  const removed = [...oldNames].filter((name) => !newNames.has(name)).sort();
  const added = [...newNames].filter((name) => !oldNames.has(name)).sort();
  return { removed, added };
};

const listSection = (heading: string, names: string[]): string[] => {
  const lines = [`${heading} (${names.length}):`];
  for (const name of names.slice(0, MAX_LISTED_NAMES)) lines.push(`- ${name}`);
  if (names.length > MAX_LISTED_NAMES) lines.push(`- …and ${names.length - MAX_LISTED_NAMES} more`);
  return lines;
};

// The newest stable version of the types package with the same major as the library version.
export const matchingTypesVersion = (typesVersions: string[], libraryVersion: string): string | null => {
  const major = semver.major(libraryVersion);
  return newestStable(typesVersions.filter((version) => semver.valid(version) && semver.major(version) === major));
};

const packageJsonSchema = z.object({ types: z.string().optional(), typings: z.string().optional() });

const fetchTypesFile = async (typesPackage: string, version: string, fetchFn: FetchLike) => {
  const packageJson = packageJsonSchema.parse(JSON.parse(await getText(`${CDN_URL}/${typesPackage}@${version}/package.json`, fetchFn)));
  const filePath = (packageJson.types || packageJson.typings || "index.d.ts").replace(/^\.\//, "");
  const url = `${CDN_URL}/${typesPackage}@${version}/${filePath}`;
  return { url, code: await getText(url, fetchFn) };
};

// null when there are no types for one of the two majors (e.g. a brand-new major).
export const fetchTypesDiff = async (
  typesPackage: string,
  from: string,
  to: string,
  fetchFn: FetchLike,
): Promise<SourceText | null> => {
  const versions = await fetchVersions(typesPackage, fetchFn);
  const oldVersion = matchingTypesVersion(versions, from);
  const newVersion = matchingTypesVersion(versions, to);
  if (!oldVersion || !newVersion || oldVersion === newVersion) return null;

  const oldFile = await fetchTypesFile(typesPackage, oldVersion, fetchFn);
  const newFile = await fetchTypesFile(typesPackage, newVersion, fetchFn);
  const { removed, added } = diffNames(declaredNames(oldFile.code), declaredNames(newFile.code));

  const lines = [
    `Names declared in ${typesPackage} ${oldVersion} → ${newVersion} (the published .d.ts files).`,
    "A removed name usually means that method or property no longer exists.",
    "",
    ...listSection("Removed", removed),
    "",
    ...listSection("Added", added),
  ];
  return { url: newFile.url, title: `Type definitions: ${typesPackage} ${oldVersion} → ${newVersion}`, text: lines.join("\n") };
};
