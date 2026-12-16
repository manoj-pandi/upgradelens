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
