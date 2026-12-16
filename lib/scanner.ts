import { parse, type ParserPlugin } from "@babel/parser";
import traverse, { type NodePath } from "@babel/traverse";
import * as t from "@babel/types";

export type Confidence = "high" | "medium";

export interface Finding {
  ruleId: string;
  file: string;
  line: number;
  column: number;
  code: string;
  fix: string | null;
  note?: string;
  message: string;
  confidence: Confidence;
}

interface NewFinding {
  ruleId: string;
  message: string;
  fix: string | null;
  note?: string;
  confidence: Confidence;
}

interface FixSuggestion {
  fix: string | null;
  note?: string;
}

interface ScanContext {
  filename: string;
  code: string;
  lines: string[];
  routerNames: string[];
  urlencodedNames: string[];
  findings: Finding[];
}

interface CallInfo {
  path: NodePath<t.CallExpression>;
  method: string;
  objectName: string | null;
  objectText: string;
  args: t.Node[];
  isRouter: boolean;
}

const DEFAULT_ROUTER_NAMES = ["app", "router"];

const ROUTE_METHODS = ["get", "post", "put", "patch", "delete", "del", "all", "use", "options", "head"];

const PATH_METHODS = [...ROUTE_METHODS, "route"];

const STATUS_AND_BODY_RULES = new Map([
  ["json", "R4"],
  ["jsonp", "R5"],
  ["send", "R6"],
]);

// ---------- Small helpers ----------

const getMethodName = (callee: t.Node): string | null => {
  if (!t.isMemberExpression(callee)) return null;
  if (!callee.computed && t.isIdentifier(callee.property)) return callee.property.name;
  if (callee.computed && t.isStringLiteral(callee.property)) return callee.property.value;
  return null;
};

const getObjectName = (callee: t.Node): string | null => {
  if (t.isMemberExpression(callee) && t.isIdentifier(callee.object)) return callee.object.name;
  return null;
};

const getSource = (context: ScanContext, node: t.Node): string => {
  const start = node.start ?? 0;
  const end = node.end ?? 0;
  return context.code.slice(start, end);
};

const getArgsSource = (context: ScanContext, args: t.Node[]): string => {
  const parts: string[] = [];
  for (const arg of args) {
    parts.push(getSource(context, arg));
  }
  return parts.join(", ");
};

const isNumber = (node: t.Node | undefined): boolean => {
  return t.isNumericLiteral(node);
};

const isRouterName = (name: string | null, context: ScanContext): boolean => {
  if (name === null) return false;
  if (context.routerNames.includes(name)) return true;
  return name.endsWith("Router");
};

const addFinding = (context: ScanContext, node: t.Node, details: NewFinding) => {
  const line = node.loc?.start.line ?? 1;
  const column = node.loc?.start.column ?? 0;
  const lineText = context.lines[line - 1] ?? "";

  const finding: Finding = {
    ruleId: details.ruleId,
    file: context.filename,
    line: line,
    column: column,
    code: lineText.trim(),
    fix: details.fix,
    message: details.message,
    confidence: details.confidence,
  };
  if (details.note) {
    finding.note = details.note;
  }
  context.findings.push(finding);
};

// ---------- Is this code inside a route handler? ----------

const isRouteCall = (callee: t.Node, context: ScanContext): boolean => {
  const method = getMethodName(callee);
  if (method === null || !ROUTE_METHODS.includes(method)) return false;
  return isRouterName(getObjectName(callee), context);
};

const findRouteHandler = (path: NodePath, context: ScanContext): NodePath | null => {
  return path.findParent((parent) => {
    if (!parent.isFunction()) return false;

    const call = parent.parentPath;
    if (call === null || !call.isCallExpression()) return false;
    if (parent.listKey !== "arguments") return false;

    return isRouteCall(call.node.callee, context);
  });
};

const getHandlerParamName = (path: NodePath, index: number, context: ScanContext): string | null => {
  const handler = findRouteHandler(path, context);
  if (handler === null || !handler.isFunction()) return null;

  const param = handler.node.params[index];
  if (t.isIdentifier(param)) return param.name;
  return null;
};

const getConfidence = (path: NodePath, name: string | null, index: number, context: ScanContext): Confidence => {
  if (name !== null && getHandlerParamName(path, index, context) === name) return "high";
  return "medium";
};

const getRequestName = (path: NodePath, context: ScanContext): string => {
  const name = getHandlerParamName(path, 0, context);
  if (name === null) return "req";
  return name;
};

// ---------- First walk: find the Express app, routers, and urlencoded ----------

const createsAppOrRouter = (node: t.Node | null | undefined): boolean => {
  if (!t.isCallExpression(node)) return false;
  const callee = node.callee;
  if (t.isIdentifier(callee, { name: "express" })) return true;
  if (t.isIdentifier(callee, { name: "Router" })) return true;
  return getObjectName(callee) === "express" && getMethodName(callee) === "Router";
};

const isExpressPackage = (node: t.Node | null | undefined): boolean => {
  if (t.isIdentifier(node, { name: "express" })) return true;
  if (!t.isCallExpression(node)) return false;
  if (!t.isIdentifier(node.callee, { name: "require" })) return false;
  return t.isStringLiteral(node.arguments[0], { value: "express" });
};

const getDestructuredName = (pattern: t.ObjectPattern, key: string): string | null => {
  for (const property of pattern.properties) {
    if (!t.isObjectProperty(property)) continue;
    if (!t.isIdentifier(property.key, { name: key })) continue;
    if (t.isIdentifier(property.value)) return property.value.name;
  }
  return null;
};

interface ExpressNames {
  routerNames: string[];
  urlencodedNames: string[];
}

const collectExpressNames = (ast: t.File): ExpressNames => {
  const routerNames = [...DEFAULT_ROUTER_NAMES];
  const urlencodedNames: string[] = [];

  traverse(ast, {
    VariableDeclarator(path) {
      const declared = path.node.id;
      const value = path.node.init;

      if (t.isIdentifier(declared) && createsAppOrRouter(value)) {
        routerNames.push(declared.name);
      }

      if (t.isObjectPattern(declared) && isExpressPackage(value)) {
        const name = getDestructuredName(declared, "urlencoded");
        if (name !== null) urlencodedNames.push(name);
      }
    },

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

const checkDel = (call: CallInfo, context: ScanContext) => {
  if (call.method !== "del" || !call.isRouter) return;
  addFinding(context, call.path.node, {
    ruleId: "R1",
    message: "app.del() was removed in Express 5. Use app.delete().",
    fix: `${call.objectText}.delete(...)`,
    confidence: "high",
  });
};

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

const checkParam = (call: CallInfo, context: ScanContext) => {
  if (call.method !== "param" || call.args.length !== 1 || call.isRouter) return;

  let name = "name";
  const first = call.args[0];
  if (t.isStringLiteral(first)) name = first.value;

  const obj = call.objectText;
  addFinding(context, call.path.node, {
    ruleId: "R3",
    message: "req.param() was removed in Express 5. Read the value from where it really comes from.",
    fix: `${obj}.params.${name}`,
    note: `If the value comes from the form or the URL query instead, use ${obj}.body.${name} or ${obj}.query.${name}.`,
    confidence: getConfidence(call.path, call.objectName, 0, context),
  });
};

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
    return;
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

const checkSendStatus = (call: CallInfo, context: ScanContext) => {
  if (call.method !== "send" || call.args.length !== 1 || !isNumber(call.args[0])) return;
  addFinding(context, call.path.node, {
    ruleId: "R7",
    message: "res.send(status) was removed in Express 5. Use res.sendStatus().",
    fix: `${call.objectText}.sendStatus(${getSource(context, call.args[0])})`,
    confidence: getConfidence(call.path, call.objectName, 1, context),
  });
};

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

const UNNAMED_STAR = /\*(?![A-Za-z_$])/g;

const REGEX_PARAM = /(:\w+)\([^)]*\)/g;

const OPTIONAL_PARAM = /([./-]?):(\w+)\?/g;

const RESERVED_CHARS = /[()[\]+!?]/;

const hasOldPathSyntax = (path: string): boolean => {
  if (RESERVED_CHARS.test(path)) return true;
  const withNamedStars = path.replace(UNNAMED_STAR, "*splat");
  return withNamedStars !== path;
};

const fixRoutePath = (path: string): FixSuggestion => {
  if (path === "*") {
    return { fix: "'/*splat'", note: "Use '/{*splat}' instead if it should also match '/'." };
  }

  const withoutRegex = path.replace(REGEX_PARAM, "$1");
  const hadRegex = withoutRegex !== path;

  const withNamedStars = withoutRegex.replace(UNNAMED_STAR, "*splat");

  const fixed = withNamedStars.replace(OPTIONAL_PARAM, "{$1:$2}");

  if (RESERVED_CHARS.test(fixed)) {
    return {
      fix: null,
      note: "Characters like ( ) [ ] + ! ? are reserved now. Use an array of paths instead of a pattern, e.g. app.get(['/a', '/b'], handler).",
    };
  }

  if (hadRegex) {
    return {
      fix: `'${fixed}'`,
      note: "Regular expressions in paths were removed. Check the value's format inside your handler instead.",
    };
  }

  const braced = fixed.replace(/\/\*splat/g, "{/*splat}");
  if (braced !== fixed) {
    return { fix: `'${fixed}'`, note: `Use '${braced}' instead if it should also match without the wildcard part.` };
  }
  return { fix: `'${fixed}'` };
};

const checkRoutePath = (call: CallInfo, context: ScanContext) => {
  if (!call.isRouter || !PATH_METHODS.includes(call.method)) return;
  const first = call.args[0];
  if (!t.isStringLiteral(first)) return;

  const routePath = first.value;
  const isRoutePath = routePath.startsWith("/") || routePath === "*";
  if (!isRoutePath || !hasOldPathSyntax(routePath)) return;

  const suggestion = fixRoutePath(routePath);
  addFinding(context, first, {
    ruleId: "C1",
    message: "This route path uses syntax that changed in Express 5. It may stop matching or throw at startup.",
    fix: suggestion.fix,
    note: suggestion.note,
    confidence: "high",
  });
};

// ---------- Rule C3: express.urlencoded() ----------

const isUrlencodedCall = (callee: t.Node, context: ScanContext): boolean => {
  if (getObjectName(callee) === "express" && getMethodName(callee) === "urlencoded") return true;
  return t.isIdentifier(callee) && context.urlencodedNames.includes(callee.name);
};

const hasExtendedOption = (options: t.ObjectExpression): boolean => {
  for (const property of options.properties) {
    if (t.isObjectProperty(property) && t.isIdentifier(property.key, { name: "extended" })) return true;
  }
  return false;
};

const checkUrlencoded = (path: NodePath<t.CallExpression>, context: ScanContext) => {
  const callee = path.node.callee;
  if (!isUrlencodedCall(callee, context)) return;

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
    fix: `${getSource(context, callee)}({ extended: true })`,
    note: "Only needed if your forms send nested fields like user[name]. Otherwise you can use { extended: false }.",
    confidence: "high",
  });
};

// ---------- Rule C2: changing req.query ----------

const getQueryOwnerName = (node: t.Node): string | null => {
  if (!t.isMemberExpression(node) || node.computed) return null;
  if (!t.isIdentifier(node.property, { name: "query" })) return null;
  if (!t.isIdentifier(node.object)) return null;
  return node.object.name;
};

const QUERY_REPLACED_MESSAGE =
  "req.query can't be replaced in Express 5 (it's read-only). This throws a TypeError in ES modules and classes, and does nothing otherwise.";
const QUERY_CHANGED_MESSAGE =
  "req.query is parsed again from the URL every time you read it in Express 5, so this change is lost.";

const reportQueryChange = (path: NodePath, ownerName: string, isReplaced: boolean, context: ScanContext) => {
  let message = QUERY_CHANGED_MESSAGE;
  let note = "Make a copy once, change the copy, and use the copy from then on.";
  if (isReplaced) {
    message = QUERY_REPLACED_MESSAGE;
    note = "Keep your own version in a variable (or in res.locals if other middleware needs it), not in req.query.";
  }

  addFinding(context, path.node, {
    ruleId: "C2",
    message: message,
    fix: `const query = { ...${ownerName}.query };`,
    note: note,
    confidence: getConfidence(path, ownerName, 0, context),
  });
};

const checkQueryAssignment = (path: NodePath<t.AssignmentExpression>, context: ScanContext) => {
  const left = path.node.left;
  if (!t.isMemberExpression(left)) return;

  const replacedOwner = getQueryOwnerName(left);
  if (replacedOwner !== null) {
    reportQueryChange(path, replacedOwner, true, context);
    return;
  }

  const changedOwner = getQueryOwnerName(left.object);
  if (changedOwner !== null) {
    reportQueryChange(path, changedOwner, false, context);
  }
};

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

export const getParserPlugins = (filename: string): ParserPlugin[] => {
  if (filename.endsWith(".tsx")) return ["typescript", "jsx"];
  if (filename.endsWith(".ts") || filename.endsWith(".mts") || filename.endsWith(".cts")) return ["typescript"];
  return ["jsx"];
};

const compareByPosition = (a: Finding, b: Finding): number => {
  if (a.line !== b.line) return a.line - b.line;
  return a.column - b.column;
};

// ---------- The scanner ----------

export const scanFile = (code: string, filename: string): Finding[] => {
  const ast = parse(code, {
    sourceType: "unambiguous",
    errorRecovery: true,
    plugins: getParserPlugins(filename),
  });

  const names = collectExpressNames(ast);
  const context: ScanContext = {
    filename: filename,
    code: code,
    lines: code.split(/\r?\n/),
    routerNames: names.routerNames,
    urlencodedNames: names.urlencodedNames,
    findings: [],
  };

  traverse(ast, {
    CallExpression(path) {
      checkUrlencoded(path, context);

      const call = getCallInfo(path, context);
      if (call === null) return;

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

    AssignmentExpression(path) {
      checkQueryAssignment(path, context);
    },

    UnaryExpression(path) {
      checkQueryDelete(path, context);
    },
  });

  return context.findings.sort(compareByPosition);
};
