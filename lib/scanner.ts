// The core of UpgradeLens: reads the code of ONE file and finds every line that breaks in Express 5.
// It never runs the code. Babel turns the code into a tree of objects (an AST, "abstract syntax tree"),
// and we look for patterns in that tree, like "a call to a method named del".
// Because we look at the tree, code inside comments and strings is never matched by mistake.
//
// How a scan works:
//   1. Parse the file into a tree.
//   2. First walk over the tree: learn which variable names hold the Express app or a router
//      (e.g. `const userRouter = express.Router()`).
//   3. Second walk: run every rule check on every function call and assignment.
import { parse, type ParserPlugin } from "@babel/parser";
import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";

// "high" = we're sure this object is Express's req/res. "medium" = probably, but check by hand.
export type Confidence = "high" | "medium";

// One problem found in the code.
export interface Finding {
  ruleId: string; // e.g. "R1" (see lib/ruleMeta.ts)
  file: string; // path of the file inside the repo
  line: number; // starts at 1
  column: number; // starts at 0
  code: string; // the old line of code, trimmed
  fix: string; // what to write instead
  message: string; // why it breaks, in plain English
  confidence: Confidence;
}

// The details a rule gives when it finds a problem. addFinding() fills in the rest (file, line, code...).
interface NewFinding {
  ruleId: string;
  message: string;
  fix: string;
  confidence: Confidence;
}

// Everything the rule checks need to know about the file being scanned.
interface ScanContext {
  filename: string;
  code: string; // the whole file
  lines: string[]; // the file split into lines, used to show the line of code in the report
  routerNames: string[]; // names that hold the Express app or a router, e.g. "app", "userRouter"
  urlencodedNames: string[]; // local names for express.urlencoded, e.g. after `const { urlencoded } = express`
  findings: Finding[]; // the results; each rule adds to this list
}

// Facts about one `something.method(...)` call, worked out once and shared by all the rule checks.
interface CallInfo {
  path: NodePath<t.CallExpression>; // where the call is in the tree
  method: string; // "send" in res.send(200)
  objectName: string | null; // "res" in res.send(200); null for chains like res.status(200).send()
  objectText: string; // the object exactly as written in the code, used in the fix text
  args: t.Node[]; // the arguments passed to the call
  isRouter: boolean; // true when the object is the Express app or a router
}

// Names that almost always hold the Express app or a router, even if we can't see where they were made.
const DEFAULT_ROUTER_NAMES = ["app", "router"];

// Methods that register a route or middleware, e.g. app.get("/users", handler).
const ROUTE_METHODS = ["get", "post", "put", "patch", "delete", "del", "all", "use", "options", "head"];

// Methods whose first argument is a route path. app.route("/users") has a path but no handler.
const PATH_METHODS = [...ROUTE_METHODS, "route"];

// Rules R4 / R5 / R6 are the same check (status and body in one call) on three methods.
// A Map (not a plain object) so names like "toString" can't match by accident.
const STATUS_AND_BODY_RULES = new Map([
  ["json", "R4"],
  ["jsonp", "R5"],
  ["send", "R6"],
]);

// ---------- Small helpers ----------

// Returns the method name of a call like `res.send()` → "send", or `res["send"]()` → "send".
// Returns null for plain function calls like `express()`.
const getMethodName = (callee: t.Node): string | null => {
  if (!t.isMemberExpression(callee)) return null;
  // res.send → the property is an Identifier named "send"
  if (!callee.computed && t.isIdentifier(callee.property)) return callee.property.name;
  // res["send"] → the property is a string
  if (callee.computed && t.isStringLiteral(callee.property)) return callee.property.value;
  return null;
};

// Returns the object's name in `res.send()` → "res". Returns null for longer chains like `res.status(200).send()`.
const getObjectName = (callee: t.Node): string | null => {
  if (t.isMemberExpression(callee) && t.isIdentifier(callee.object)) return callee.object.name;
  return null;
};

// Returns the original source text of a node, e.g. the text `{ id }` for an object argument.
const getSource = (context: ScanContext, node: t.Node): string => {
  const start = node.start ?? 0;
  const end = node.end ?? 0;
  return context.code.slice(start, end);
};

// Returns the source text of all the arguments, e.g. `"/a.txt", options`.
const getArgsSource = (context: ScanContext, args: t.Node[]): string => {
  const parts: string[] = [];
  for (const arg of args) {
    parts.push(getSource(context, arg));
  }
  return parts.join(", ");
};

// True if the node is a plain number like 200.
const isNumber = (node: t.Node | undefined): boolean => {
  return t.isNumericLiteral(node);
};

// True if this name holds the Express app or a router.
// Names ending in "Router" (like `adminRouter`) count too, even when they were created in another file.
const isRouterName = (name: string | null, context: ScanContext): boolean => {
  if (name === null) return false;
  if (context.routerNames.includes(name)) return true;
  return name.endsWith("Router");
};

// Adds one finding to the results. `node` is where the problem is; we read its line and column from Babel.
const addFinding = (context: ScanContext, node: t.Node, details: NewFinding) => {
  const line = node.loc?.start.line ?? 1;
  const column = node.loc?.start.column ?? 0;
  const lineText = context.lines[line - 1] ?? "";

  context.findings.push({
    ruleId: details.ruleId,
    file: context.filename,
    line: line,
    column: column,
    code: lineText.trim(),
    fix: details.fix,
    message: details.message,
    confidence: details.confidence,
  });
};

// ---------- Is this code inside a route handler? ----------

// True if this call registers a route on a router, e.g. app.get(...) or userRouter.post(...).
const isRouteCall = (callee: t.Node, context: ScanContext): boolean => {
  const method = getMethodName(callee);
  if (method === null || !ROUTE_METHODS.includes(method)) return false;
  return isRouterName(getObjectName(callee), context);
};

// Finds the route handler that contains this code, e.g. the `(req, res) => {...}` in
// `app.get("/users", (req, res) => {...})`. Returns null if the code isn't inside one.
const findRouteHandler = (path: NodePath, context: ScanContext): NodePath | null => {
  // Walk up the tree (this code → its parent → ...) until we find a function passed to app.get(...) and co.
  return path.findParent((parent) => {
    if (!parent.isFunction()) return false;

    // The function must be an argument of a call...
    const call = parent.parentPath;
    if (call === null || !call.isCallExpression()) return false;
    if (parent.listKey !== "arguments") return false;

    // ...and that call must be app.get(...), router.post(...), and so on.
    return isRouteCall(call.node.callee, context);
  });
};

// Returns the name of the route handler's parameter at `index` (0 = req, 1 = res), or null.
const getHandlerParamName = (path: NodePath, index: number, context: ScanContext): string | null => {
  const handler = findRouteHandler(path, context);
  if (handler === null || !handler.isFunction()) return null;

  const param = handler.node.params[index];
  if (t.isIdentifier(param)) return param.name;
  return null;
};

// "high" when `name` really is the route handler's req (index 0) or res (index 1) parameter.
// Otherwise "medium": it's probably req/res, but it could be any object with the same method name.
const getConfidence = (path: NodePath, name: string | null, index: number, context: ScanContext): Confidence => {
  if (name !== null && getHandlerParamName(path, index, context) === name) return "high";
  return "medium";
};

// The name the handler uses for the request, e.g. "request" in (request, response) => ...
// Used to write fixes that match the user's own code. Defaults to "req".
const getRequestName = (path: NodePath, context: ScanContext): string => {
  const name = getHandlerParamName(path, 0, context);
  if (name === null) return "req";
  return name;
};

// ---------- First walk: find the Express app, routers, and urlencoded ----------

// True if this code creates an Express app or router: express(), express.Router(), or Router().
const createsAppOrRouter = (node: t.Node | null | undefined): boolean => {
  if (!t.isCallExpression(node)) return false;
  const callee = node.callee;
  // express()
  if (t.isIdentifier(callee, { name: "express" })) return true;
  // Router(), after `const { Router } = require("express")`
  if (t.isIdentifier(callee, { name: "Router" })) return true;
  // express.Router()
  return getObjectName(callee) === "express" && getMethodName(callee) === "Router";
};

// True if this code is the express package: the `express` variable, or require("express").
const isExpressPackage = (node: t.Node | null | undefined): boolean => {
  if (t.isIdentifier(node, { name: "express" })) return true;
  if (!t.isCallExpression(node)) return false;
  if (!t.isIdentifier(node.callee, { name: "require" })) return false;
  return t.isStringLiteral(node.arguments[0], { value: "express" });
};

// In `const { urlencoded } = ...` returns "urlencoded". In `const { urlencoded: parseForm } = ...`
// returns "parseForm", the name the code really uses. Returns null if `key` isn't in the braces.
const getDestructuredName = (pattern: t.ObjectPattern, key: string): string | null => {
  for (const property of pattern.properties) {
    if (!t.isObjectProperty(property)) continue;
    if (!t.isIdentifier(property.key, { name: key })) continue;
    if (t.isIdentifier(property.value)) return property.value.name;
  }
  return null;
};

// The names found by the first walk.
interface ExpressNames {
  routerNames: string[];
  urlencodedNames: string[];
}

// Walks the whole file once and collects the names that hold the Express app, a router, or urlencoded.
// We need these BEFORE the rule checks, because a router can be used above the line that creates it
// (for example inside a function that is written earlier in the file).
const collectExpressNames = (ast: t.File): ExpressNames => {
  const routerNames = [...DEFAULT_ROUTER_NAMES];
  const urlencodedNames: string[] = [];

  traverse(ast, {
    // Runs for every `const x = ...` (and let / var).
    VariableDeclarator(path) {
      const declared = path.node.id; // the left side
      const value = path.node.init; // the right side

      // const userRouter = express.Router();
      if (t.isIdentifier(declared) && createsAppOrRouter(value)) {
        routerNames.push(declared.name);
      }

      // const { urlencoded } = require("express");   or   const { urlencoded } = express;
      if (t.isObjectPattern(declared) && isExpressPackage(value)) {
        const name = getDestructuredName(declared, "urlencoded");
        if (name !== null) urlencodedNames.push(name);
      }
    },

    // Runs for every import line. We want: import { urlencoded } from "express";
    ImportDeclaration(path) {
      if (path.node.source.value !== "express") return;
      for (const specifier of path.node.specifiers) {
        if (t.isImportSpecifier(specifier) && t.isIdentifier(specifier.imported, { name: "urlencoded" })) {
          urlencodedNames.push(specifier.local.name);
        }
      }
    },
  });

  return { routerNames, urlencodedNames };
};

// ---------- Rules for calls like res.send(...) ----------

// Works out the shared facts about a `something.method(...)` call. Returns null for plain calls like `express()`.
const getCallInfo = (path: NodePath<t.CallExpression>, context: ScanContext): CallInfo | null => {
  const callee = path.node.callee;
  const method = getMethodName(callee);
  if (method === null || !t.isMemberExpression(callee)) return null;

  const objectName = getObjectName(callee);
  return {
    path: path,
    method: method,
    objectName: objectName,
    objectText: getSource(context, callee.object),
    args: path.node.arguments,
    isRouter: isRouterName(objectName, context),
  };
};

// R1: app.del() was renamed to app.delete().
// Only for the app or a router: other libraries have their own .del() (like redis.del(key)) that is fine.
const checkDel = (call: CallInfo, context: ScanContext) => {
  if (call.method !== "del" || !call.isRouter) return;
  addFinding(context, call.path.node, {
    ruleId: "R1",
    message: "app.del() was removed in Express 5. Use app.delete().",
    fix: `${call.objectText}.delete(...)`,
    confidence: "high",
  });
};

// R2: req.acceptsCharset() and co. are now plural.
const checkAccepts = (call: CallInfo, context: ScanContext) => {
  const oldNames = ["acceptsCharset", "acceptsEncoding", "acceptsLanguage"];
  if (!oldNames.includes(call.method)) return;
  addFinding(context, call.path.node, {
    ruleId: "R2",
    message: `req.${call.method}() was removed in Express 5. Use req.${call.method}s().`,
    fix: `${call.objectText}.${call.method}s(${getArgsSource(context, call.args)})`,
    confidence: getConfidence(call.path, call.objectName, 0, context),
  });
};

// R3: req.param(name) was removed. app.param("id", fn) is a different API that still exists, so skip routers.
const checkParam = (call: CallInfo, context: ScanContext) => {
  if (call.method !== "param" || call.args.length !== 1 || call.isRouter) return;

  let name = "name";
  const first = call.args[0];
  if (t.isStringLiteral(first)) name = first.value;

  const obj = call.objectText;
  addFinding(context, call.path.node, {
    ruleId: "R3",
    message: "req.param() was removed in Express 5. Read the value from where it really comes from.",
    fix: `${obj}.params.${name}, ${obj}.body.${name}, or ${obj}.query.${name}`,
    confidence: getConfidence(call.path, call.objectName, 0, context),
  });
};

// R4 / R5 / R6: a status and a body in the same call.
//   res.json(obj, 201)  (body first)   and   res.json(201, obj)  (status first)
// Both were removed. The fix is the same: res.status(201).json(obj).
const checkStatusAndBody = (call: CallInfo, context: ScanContext) => {
  const ruleId = STATUS_AND_BODY_RULES.get(call.method);
  if (ruleId === undefined || call.args.length !== 2) return;

  const first = call.args[0];
  const second = call.args[1];
  let statusNode: t.Node;
  let bodyNode: t.Node;
  let shape: string;
  if (!isNumber(first) && isNumber(second)) {
    bodyNode = first;
    statusNode = second;
    shape = "(body, status)";
  } else if (isNumber(first) && !isNumber(second)) {
    statusNode = first;
    bodyNode = second;
    shape = "(status, body)";
  } else {
    return; // two numbers, or no number at all: not this rule
  }

  const status = getSource(context, statusNode);
  const body = getSource(context, bodyNode);
  addFinding(context, call.path.node, {
    ruleId: ruleId,
    message: `res.${call.method}${shape} was removed in Express 5. Set the status first.`,
    fix: `${call.objectText}.status(${status}).${call.method}(${body})`,
    confidence: getConfidence(call.path, call.objectName, 1, context),
  });
};

// R7: res.send(200) no longer sends a status code; it would send the number as the body.
const checkSendStatus = (call: CallInfo, context: ScanContext) => {
  if (call.method !== "send" || call.args.length !== 1 || !isNumber(call.args[0])) return;
  addFinding(context, call.path.node, {
    ruleId: "R7",
    message: "res.send(status) was removed in Express 5. Use res.sendStatus().",
    fix: `${call.objectText}.sendStatus(${getSource(context, call.args[0])})`,
    confidence: getConfidence(call.path, call.objectName, 1, context),
  });
};

// R8: res.redirect(url, status). The status now comes first.
const checkRedirectOrder = (call: CallInfo, context: ScanContext) => {
  if (call.method !== "redirect" || call.args.length !== 2) return;
  const url = call.args[0];
  const status = call.args[1];
  if (isNumber(url) || !isNumber(status)) return;

  addFinding(context, call.path.node, {
    ruleId: "R8",
    message: "res.redirect(url, status) was removed in Express 5. Put the status first.",
    fix: `${call.objectText}.redirect(${getSource(context, status)}, ${getSource(context, url)})`,
    confidence: getConfidence(call.path, call.objectName, 1, context),
  });
};

// R9: the magic string 'back' was removed from res.redirect() and res.location().
const checkBack = (call: CallInfo, context: ScanContext) => {
  if (call.method !== "redirect" && call.method !== "location") return;
  if (call.args.length !== 1) return;
  const first = call.args[0];
  if (!t.isStringLiteral(first) || first.value !== "back") return;

  const req = getRequestName(call.path, context);
  addFinding(context, call.path.node, {
    ruleId: "R9",
    message: `res.${call.method}('back') was removed in Express 5. Read the Referrer header yourself.`,
    fix: `${call.objectText}.${call.method}(${req}.get('Referrer') || '/')`,
    confidence: getConfidence(call.path, call.objectName, 1, context),
  });
};

// R10: res.sendfile() was renamed to res.sendFile().
const checkSendfile = (call: CallInfo, context: ScanContext) => {
  if (call.method !== "sendfile") return;
  addFinding(context, call.path.node, {
    ruleId: "R10",
    message: "res.sendfile() was removed in Express 5. Use res.sendFile() (capital F).",
    fix: `${call.objectText}.sendFile(${getArgsSource(context, call.args)})`,
    confidence: getConfidence(call.path, call.objectName, 1, context),
  });
};

// ---------- Rule C1: route path syntax ----------

// Express 5 uses a new route path syntax (path-to-regexp v8):
// - a wildcard must have a name:      "/files/*"     → "/files/*splat"
// - optional parts use braces:        "/:file.:ext?" → "/:file{.:ext}"
// - no regular expressions in paths:  "/:id(\d+)"    → "/:id", then check the value in your code
// - these characters are reserved:    ( ) [ ] + ! ?
//
// The "g" at the end of a pattern means "every match", so .replace() changes all of them, not just the first.

// A "*" that is NOT followed by a name. Matches in "/files/*", not in "/files/*splat".
//   \*              a star
//   (?![A-Za-z_$])  "and the next character is not a letter, _ or $" (it only looks, it doesn't take it)
const UNNAMED_STAR = /\*(?![A-Za-z_$])/g;

// A parameter with a regular expression in brackets, e.g. ":id(\d+)".
//   (:\w+)     group 1: the parameter, like ":id"
//   \([^)]*\)  an opening bracket, anything except a closing bracket, then the closing bracket
const REGEX_PARAM = /(:\w+)\([^)]*\)/g;

// An optional parameter like "/:id?" or ".:ext?".
//   ([./-]?)  group 1: an optional ".", "/" or "-" just before the parameter
//   :(\w+)    group 2: the parameter name after the colon
//   \?        the old "optional" question mark
const OPTIONAL_PARAM = /([./-]?):(\w+)\?/g;

// Any one of the reserved characters ( ) [ ] + ! ?
// No "g" here on purpose: we only use it with .test(), and .test() with "g" remembers its last
// position between calls, which causes confusing bugs.
const RESERVED_CHARS = /[()[\]+!?]/;

// True if the route path uses syntax that changed in Express 5.
const hasOldPathSyntax = (path: string): boolean => {
  if (RESERVED_CHARS.test(path)) return true;
  // If naming the stars changes the path, it had an unnamed star.
  const withNamedStars = path.replace(UNNAMED_STAR, "*splat");
  return withNamedStars !== path;
};

// Builds the suggested fix for an old route path.
const fixRoutePath = (path: string): string => {
  // "Match everything" needs a leading slash and a name now.
  if (path === "*") return "'/*splat' (or '/{*splat}' to also match '/')";

  // Step 1: remove regular expressions from parameters: "/:id(\d+)" → "/:id"
  const withoutRegex = path.replace(REGEX_PARAM, "$1");
  const hadRegex = withoutRegex !== path;

  // Step 2: name the stars: "/files/*" → "/files/*splat"
  const withNamedStars = withoutRegex.replace(UNNAMED_STAR, "*splat");

  // Step 3: optional parameters use braces: "/:id?" → "{/:id}"
  const fixed = withNamedStars.replace(OPTIONAL_PARAM, "{$1:$2}");

  // If anything unsupported is left (like "(a|b)" or "+"), we can't rewrite it safely; give advice instead.
  if (RESERVED_CHARS.test(fixed)) {
    return "Characters like ( ) [ ] + ! ? are reserved now. Use an array of paths, e.g. ['/a', '/b'], instead of a pattern.";
  }

  if (hadRegex) {
    return `'${fixed}', then check the value's format inside your handler (regular expressions in paths were removed)`;
  }

  // "/files/*splat" no longer matches plain "/files". Wrapping it in braces makes that part optional.
  const braced = fixed.replace(/\/\*splat/g, "{/*splat}");
  if (braced !== fixed) {
    return `'${fixed}' (or '${braced}' to also match without the wildcard part)`;
  }
  return `'${fixed}'`;
};

// C1: route paths with old syntax. Only paths starting with "/" (or exactly "*") are routes;
// this skips settings like app.get("env").
const checkRoutePath = (call: CallInfo, context: ScanContext) => {
  if (!call.isRouter || !PATH_METHODS.includes(call.method)) return;
  const first = call.args[0];
  if (!t.isStringLiteral(first)) return;

  const routePath = first.value;
  const isRoutePath = routePath.startsWith("/") || routePath === "*";
  if (!isRoutePath || !hasOldPathSyntax(routePath)) return;

  addFinding(context, first, {
    ruleId: "C1",
    message: "This route path uses syntax that changed in Express 5. It may stop matching or throw at startup.",
    fix: fixRoutePath(routePath),
    confidence: "high",
  });
};

// ---------- Rule C3: express.urlencoded() ----------

// True for express.urlencoded(...), and for urlencoded(...) after `const { urlencoded } = require("express")`.
const isUrlencodedCall = (callee: t.Node, context: ScanContext): boolean => {
  if (getObjectName(callee) === "express" && getMethodName(callee) === "urlencoded") return true;
  return t.isIdentifier(callee) && context.urlencodedNames.includes(callee.name);
};

// True if an options object like { extended: true, limit: "1mb" } has the `extended` key.
const hasExtendedOption = (options: t.ObjectExpression): boolean => {
  for (const property of options.properties) {
    if (t.isObjectProperty(property) && t.isIdentifier(property.key, { name: "extended" })) return true;
  }
  return false;
};

// C3: express.urlencoded() now defaults to extended: false.
const checkUrlencoded = (path: NodePath<t.CallExpression>, context: ScanContext) => {
  const callee = path.node.callee;
  if (!isUrlencodedCall(callee, context)) return;

  // Report when there are no options at all, or an options object without the `extended` key.
  // If the options are a variable we can't see inside, we skip it to avoid a false alarm.
  const options = path.node.arguments[0];
  let isMissingExtended = false;
  if (options === undefined) {
    isMissingExtended = true;
  } else if (t.isObjectExpression(options) && !hasExtendedOption(options)) {
    isMissingExtended = true;
  }
  if (!isMissingExtended) return;

  addFinding(context, path.node, {
    ruleId: "C3",
    message: "express.urlencoded() now defaults to extended: false, so nested form fields like user[name] are no longer turned into objects.",
    fix: `${getSource(context, callee)}({ extended: true }) if you rely on nested form data`,
    confidence: "high",
  });
};

// ---------- Rule C2: changing req.query ----------

// For `req.query` returns "req" (or whatever the object is called). For anything else returns null.
const getQueryOwnerName = (node: t.Node): string | null => {
  if (!t.isMemberExpression(node) || node.computed) return null;
  if (!t.isIdentifier(node.property, { name: "query" })) return null;
  if (!t.isIdentifier(node.object)) return null;
  return node.object.name;
};

// In Express 5, req.query is a "getter": a property that runs a function every time you read it.
// That function parses the URL again and returns a NEW object each time. So:
// - replacing it (req.query = {...}) throws a TypeError in strict mode (ES modules, classes)
//   and is silently ignored otherwise,
// - changing it (req.query.page = 1, delete req.query.page) changes an object nobody will see again.
const QUERY_REPLACED_MESSAGE =
  "req.query can't be replaced in Express 5 (it's read-only). This throws a TypeError in ES modules and classes, and does nothing otherwise.";
const QUERY_CHANGED_MESSAGE =
  "req.query is parsed again from the URL every time you read it in Express 5, so this change is lost.";

// Adds a C2 finding for code that changes `<ownerName>.query`.
const reportQueryChange = (path: NodePath, ownerName: string, isReplaced: boolean, context: ScanContext) => {
  let message = QUERY_CHANGED_MESSAGE;
  let fix = `Copy it first and change the copy: const query = { ...${ownerName}.query }`;
  if (isReplaced) {
    message = QUERY_REPLACED_MESSAGE;
    fix = "Keep your version somewhere else, e.g. res.locals.query = { ... }";
  }

  addFinding(context, path.node, {
    ruleId: "C2",
    message: message,
    fix: fix,
    confidence: getConfidence(path, ownerName, 0, context),
  });
};

// C2 for assignments: `req.query = {...}` and `req.query.page = 1`.
const checkQueryAssignment = (path: NodePath<t.AssignmentExpression>, context: ScanContext) => {
  const left = path.node.left;
  if (!t.isMemberExpression(left)) return;

  // req.query = {...}
  const replacedOwner = getQueryOwnerName(left);
  if (replacedOwner !== null) {
    reportQueryChange(path, replacedOwner, true, context);
    return;
  }

  // req.query.page = 1  (the object being changed is `req.query`)
  const changedOwner = getQueryOwnerName(left.object);
  if (changedOwner !== null) {
    reportQueryChange(path, changedOwner, false, context);
  }
};

// C2 for deleting: `delete req.query.page`.
const checkQueryDelete = (path: NodePath<t.UnaryExpression>, context: ScanContext) => {
  if (path.node.operator !== "delete") return;
  const target = path.node.argument;
  if (!t.isMemberExpression(target)) return;

  const owner = getQueryOwnerName(target.object);
  if (owner !== null) {
    reportQueryChange(path, owner, false, context);
  }
};

// ---------- Parsing ----------

// Picks the Babel plugins for a file. TypeScript files need the "typescript" plugin.
// Only .tsx (and JS files) get "jsx": in a plain .ts file, JSX would break valid code like `<T>(x: T) => x`.
const getParserPlugins = (filename: string): ParserPlugin[] => {
  if (filename.endsWith(".tsx")) return ["typescript", "jsx"];
  if (filename.endsWith(".ts") || filename.endsWith(".mts") || filename.endsWith(".cts")) return ["typescript"];
  return ["jsx"];
};

// Sorts findings top to bottom: by line, and by column when two are on the same line.
const compareByPosition = (a: Finding, b: Finding): number => {
  if (a.line !== b.line) return a.line - b.line;
  return a.column - b.column;
};

// ---------- The scanner ----------

// Scans one file and returns its findings, sorted by line.
// Throws if the code is too broken to parse; the caller (scanRepo) catches that and marks the file as skipped.
export const scanFile = (code: string, filename: string): Finding[] => {
  // Step 1: parse the code into a tree.
  const ast = parse(code, {
    sourceType: "unambiguous", // works for both `require(...)` files and `import` files
    errorRecovery: true, // keep going after small syntax errors instead of failing the whole file
    plugins: getParserPlugins(filename),
  });

  // Step 2: learn the names of the app, routers, and urlencoded.
  const names = collectExpressNames(ast);
  const context: ScanContext = {
    filename: filename,
    code: code,
    lines: code.split(/\r?\n/), // split on Windows (\r\n) and Unix (\n) line endings
    routerNames: names.routerNames,
    urlencodedNames: names.urlencodedNames,
    findings: [],
  };

  // Step 3: run the rule checks.
  traverse(ast, {
    // Runs once for every function call in the file, e.g. res.send(200).
    CallExpression(path) {
      checkUrlencoded(path, context); // works on plain calls too, like urlencoded()

      const call = getCallInfo(path, context);
      if (call === null) return; // not a `something.method()` call

      checkDel(call, context);
      checkAccepts(call, context);
      checkParam(call, context);
      checkStatusAndBody(call, context);
      checkSendStatus(call, context);
      checkRedirectOrder(call, context);
      checkBack(call, context);
      checkSendfile(call, context);
      checkRoutePath(call, context);
    },

    // Runs once for every assignment, e.g. req.query.page = 1.
    AssignmentExpression(path) {
      checkQueryAssignment(path, context);
    },

    // Runs once for every `delete x`, `typeof x`, `!x` and so on. We only care about `delete`.
    UnaryExpression(path) {
      checkQueryDelete(path, context);
    },
  });

  return context.findings.sort(compareByPosition);
};
