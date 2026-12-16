import { createTwoFilesPatch, FILE_HEADERS_ONLY } from "diff";

export interface ChangedFile {
  path: string;
  oldContent: string;
  newContent: string;
}

// A unified diff for one file. The a/ and b/ prefixes are what `git apply` expects
// (it strips one folder level by default). Returns "" when nothing changed.
export const createFileDiff = (file: ChangedFile): string => {
  if (file.oldContent === file.newContent) return "";

  return createTwoFilesPatch(`a/${file.path}`, `b/${file.path}`, file.oldContent, file.newContent, undefined, undefined, {
    context: 3,
    // Only the ---/+++ lines: no "Index:" or "=====" lines that git doesn't need.
    headerOptions: FILE_HEADERS_ONLY,
  });
};

// One .patch file with every changed file, ready for `git apply`.
export const createCombinedPatch = (files: ChangedFile[]): string => {
  const diffs: string[] = [];
  for (const file of files) {
    const diff = createFileDiff(file);
    if (diff !== "") diffs.push(diff);
  }
  return diffs.join("");
};

// The added lines of a diff, without the "+" signs and without their shared
// indentation. Used as the text for the "Copy fix" button.
export const getAddedCode = (diff: string): string => {
  const added: string[] = [];
  for (const line of diff.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) {
      added.push(line.slice(1).replace(/\r$/, ""));
    }
  }

  let indent = Infinity;
  for (const line of added) {
    if (line.trim() === "") continue;
    const lineIndent = line.length - line.trimStart().length;
    indent = Math.min(indent, lineIndent);
  }
  if (indent === Infinity) indent = 0;

  return added.map((line) => line.slice(indent)).join("\n");
};
