import * as t from "@babel/types";

// A change to the original text: replace the characters from `start` to `end`
// with `text`. When start === end it is a pure insert.
export interface TextEdit {
  start: number;
  end: number;
  text: string;
}

// One safe fix.
// - matches:  re-checks the exact shape the scanner flagged, so we never change a call that only looks similar.
// - findRisk: (optional) a reason why this particular call is NOT safe to change.
// - getEdits: the text changes. We only ever touch the characters of the flagged call,
//   so formatting and comments everywhere else stay exactly as they were.
export interface RuleFix {
  matches: (call: t.CallExpression) => boolean;
  findRisk?: (call: t.CallExpression, code: string) => string | null;
  getEdits: (call: t.CallExpression, code: string) => TextEdit[];
}

// ---------- Small helpers ----------

// Only plain `obj.method(...)` calls. Unusual shapes like obj["method"](...) are skipped on purpose.
const getMethodName = (call: t.CallExpression): string | null => {
  const callee = call.callee;
  if (!t.isMemberExpression(callee) || callee.computed) return null;
  if (!t.isIdentifier(callee.property)) return null;
  return callee.property.name;
};

const getStart = (node: t.Node): number => node.start ?? 0;
const getEnd = (node: t.Node): number => node.end ?? 0;

const getText = (code: string, node: t.Node): string => code.slice(getStart(node), getEnd(node));

// Replaces just the method name, e.g. `del` in `app.del(...)`.
const renameMethod = (call: t.CallExpression, newName: string): TextEdit[] => {
  const callee = call.callee as t.MemberExpression;
  return [{ start: getStart(callee.property), end: getEnd(callee.property), text: newName }];
};

// A parenthesized number like (404) is not a plain number literal, so it is not fixed.
const isNumber = (node: t.Node | undefined): boolean => {
  return t.isNumericLiteral(node);
};

// ---------- Rename rules ----------

const renameFix = (oldName: string, newName: string): RuleFix => {
  return {
    matches: (call) => getMethodName(call) === oldName,
    getEdits: (call) => renameMethod(call, newName),
  };
};

const ACCEPTS_METHODS = ["acceptsCharset", "acceptsEncoding", "acceptsLanguage"];

const acceptsFix: RuleFix = {
  matches: (call) => {
    const method = getMethodName(call);
    return method !== null && ACCEPTS_METHODS.includes(method);
  },
  getEdits: (call) => renameMethod(call, getMethodName(call) + "s"),
};

// ---------- R7: res.send(404) -> res.sendStatus(404) ----------

const sendStatusFix: RuleFix = {
  matches: (call) => {
    return getMethodName(call) === "send" && call.arguments.length === 1 && isNumber(call.arguments[0]);
  },
  getEdits: (call) => renameMethod(call, "sendStatus"),
};

// ---------- R4 / R5 / R6: res.json(obj, 400) -> res.status(400).json(obj) ----------

// Exactly one of the two arguments must be a number literal. If both are
// numbers (res.send(200, 404)) we can't tell which one Express treated as the status.
export const COMMENT_BETWEEN_ARGS_RISK = "comment between arguments — fix by hand";

// Between two arguments there can only be commas, whitespace and comments
// (parentheses belong to the argument nodes), so a "/" here means a comment.
// The fix deletes that text, so we leave it for a human instead of losing the comment.
const hasCommentBetweenArgs = (call: t.CallExpression, code: string): boolean => {
  const between = code.slice(getEnd(call.arguments[0]), getStart(call.arguments[1]));
  return between.includes("/");
};

const statusAndBodyFix = (method: string): RuleFix => {
  return {
    findRisk: (call, code) => {
      if (hasCommentBetweenArgs(call, code)) return COMMENT_BETWEEN_ARGS_RISK;
      return null;
    },
    matches: (call) => {
      if (getMethodName(call) !== method || call.arguments.length !== 2) return false;
      const first = call.arguments[0];
      const second = call.arguments[1];
      if (t.isSpreadElement(first) || t.isSpreadElement(second)) return false;
      return isNumber(first) !== isNumber(second);
    },
    getEdits: (call, code) => {
      const callee = call.callee as t.MemberExpression;
      const first = call.arguments[0];
      const second = call.arguments[1];

      // Two edits: add `.status(N)` right after `res`, and remove the status argument
      // together with its comma, so the body keeps its own formatting.
      if (isNumber(second)) {
        // (body, status): remove from the end of the body to the end of the status -> ", 400"
        return [
          { start: getEnd(callee.object), end: getEnd(callee.object), text: `.status(${getText(code, second)})` },
          { start: getEnd(first), end: getEnd(second), text: "" },
        ];
      }
      // (status, body): remove from the start of the status to the start of the body -> "400, "
      return [
        { start: getEnd(callee.object), end: getEnd(callee.object), text: `.status(${getText(code, first)})` },
        { start: getStart(first), end: getStart(second), text: "" },
      ];
    },
  };
};

// ---------- R8: res.redirect(url, 301) -> res.redirect(301, url) ----------

const redirectFix: RuleFix = {
  matches: (call) => {
    if (getMethodName(call) !== "redirect" || call.arguments.length !== 2) return false;
    const url = call.arguments[0];
    const status = call.arguments[1];
    if (t.isSpreadElement(url)) return false;
    return !isNumber(url) && isNumber(status);
  },
  getEdits: (call, code) => {
    const url = call.arguments[0];
    const status = call.arguments[1];
    // Swap the two argument texts; the comma and spacing between them stay.
    return [
      { start: getStart(url), end: getEnd(url), text: getText(code, status) },
      { start: getStart(status), end: getEnd(status), text: getText(code, url) },
    ];
  },
};

// ---------- R10: res.sendfile(p) -> res.sendFile(p) ----------

// Not a pure rename: sendFile() throws unless the path is absolute or a `root`
// option is given, while the old sendfile() also took relative paths.
// So we only rename when we can SEE that the path is absolute.

const isDirname = (node: t.Node | undefined): boolean => {
  return t.isIdentifier(node, { name: "__dirname" });
};

// path.resolve(...) always returns an absolute path; path.join(__dirname, ...) too.
const isAbsolutePathCall = (node: t.Node): boolean => {
  if (!t.isCallExpression(node)) return false;
  const callee = node.callee;
  if (!t.isMemberExpression(callee) || callee.computed) return false;
  if (!t.isIdentifier(callee.object, { name: "path" })) return false;
  if (t.isIdentifier(callee.property, { name: "resolve" })) return true;
  return t.isIdentifier(callee.property, { name: "join" }) && isDirname(node.arguments[0]);
};

const isClearlyAbsolutePath = (node: t.Node | undefined): boolean => {
  if (node === undefined) return false;
  if (t.isStringLiteral(node)) return node.value.startsWith("/");
  if (isDirname(node)) return true;
  if (t.isBinaryExpression(node, { operator: "+" })) return isDirname(node.left);
  if (t.isTemplateLiteral(node)) {
    const start = node.quasis[0].value.raw;
    if (start.startsWith("/")) return true;
    return start === "" && isDirname(node.expressions[0]);
  }
  return isAbsolutePathCall(node);
};

const hasRootOption = (node: t.Node | undefined): boolean => {
  if (!t.isObjectExpression(node)) return false;
  return node.properties.some((property) => t.isObjectProperty(property) && t.isIdentifier(property.key, { name: "root" }));
};

export const RELATIVE_PATH_RISK =
  "The path may be relative. sendFile() needs an absolute path or a root option, so please fix it by hand.";

const sendFileFix: RuleFix = {
  matches: (call) => getMethodName(call) === "sendfile",
  findRisk: (call) => {
    if (isClearlyAbsolutePath(call.arguments[0]) || hasRootOption(call.arguments[1])) return null;
    return RELATIVE_PATH_RISK;
  },
  getEdits: (call) => renameMethod(call, "sendFile"),
};

// ---------- The table the fix engine uses ----------

export const RULE_FIXES: Record<string, RuleFix> = {
  R1: renameFix("del", "delete"),
  R2: acceptsFix,
  R4: statusAndBodyFix("json"),
  R5: statusAndBodyFix("jsonp"),
  R6: statusAndBodyFix("send"),
  R7: sendStatusFix,
  R8: redirectFix,
  R10: sendFileFix,
};
