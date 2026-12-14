export type RuleKind = "removed" | "behavior";

export interface RuleMeta {
  id: string;
  kind: RuleKind;
  code: string;
  description: string;
  // Example code before and after the fix, plus a one-line reason.
  // Shown in the "What it checks" explorer on the home page.
  before: string;
  after: string;
  why: string;
}

export const RULES: RuleMeta[] = [
  {
    id: "R1",
    kind: "removed",
    code: "app.del()",
    description: "Renamed to app.delete()",
    before: "app.del('/item/:id', handler)",
    after: "app.delete('/item/:id', handler)",
    why: "app.del() was removed. Express 5 only has app.delete().",
  },
  {
    id: "R2",
    kind: "removed",
    code: "req.acceptsCharset() & co.",
    description: "Now plural: acceptsCharsets()",
    before: "req.acceptsCharset('utf-8')",
    after: "req.acceptsCharsets('utf-8')",
    why: "The singular names were removed. acceptsEncoding and acceptsLanguage get an s too.",
  },
  {
    id: "R3",
    kind: "removed",
    code: "req.param(name)",
    description: "Use req.params, req.body, or req.query",
    before: "const id = req.param('id')",
    after: "const id = req.params.id",
    why: "req.param() was removed. Read from req.params, req.body or req.query directly.",
  },
  {
    id: "R4",
    kind: "removed",
    code: "res.json(obj, status)",
    description: "Either order. Use res.status(status).json(obj)",
    before: "res.json({ ok: false }, 400)",
    after: "res.status(400).json({ ok: false })",
    why: "The two-argument form was removed. Set the status first.",
  },
  {
    id: "R5",
    kind: "removed",
    code: "res.jsonp(obj, status)",
    description: "Either order. Use res.status(status).jsonp(obj)",
    before: "res.jsonp(data, 200)",
    after: "res.status(200).jsonp(data)",
    why: "The two-argument form was removed. Set the status first.",
  },
  {
    id: "R6",
    kind: "removed",
    code: "res.send(body, status)",
    description: "Either order. Use res.status(status).send(body)",
    before: "res.send('Not found', 404)",
    after: "res.status(404).send('Not found')",
    why: "The two-argument form was removed. Set the status first.",
  },
  {
    id: "R7",
    kind: "removed",
    code: "res.send(status)",
    description: "Use res.sendStatus(status)",
    before: "res.send(200)",
    after: "res.sendStatus(200)",
    why: "Sending a bare number as the status was removed. Use res.sendStatus().",
  },
  {
    id: "R8",
    kind: "removed",
    code: "res.redirect(url, status)",
    description: "Status comes first now",
    before: "res.redirect('/login', 301)",
    after: "res.redirect(301, '/login')",
    why: "The argument order changed: status first, then the URL.",
  },
  {
    id: "R9",
    kind: "removed",
    code: "res.redirect('back')",
    description: "Use the Referrer header",
    before: "res.redirect('back')",
    after: "res.redirect(req.get('Referrer') || '/')",
    why: "The magic 'back' value was removed. Read the Referrer header yourself.",
  },
  {
    id: "R10",
    kind: "removed",
    code: "res.sendfile()",
    description: "Renamed to res.sendFile()",
    before: "res.sendfile(path)",
    after: "res.sendFile(path)",
    why: "The lowercase sendfile() was removed. Use sendFile().",
  },
  {
    id: "C1",
    kind: "behavior",
    code: "'/files/*'  '/:id?'",
    description: "Old route path syntax stops matching or throws",
    before: "app.get('/files/*', h)  app.get('/user/:id?', h)",
    after: "app.get('/files/*path', h)  app.get('/user{/:id}', h)",
    why: "Route paths use a new syntax. Wildcards need a name and optional parts use braces, or the route stops matching or throws.",
  },
  {
    id: "C2",
    kind: "behavior",
    code: "req.query.page = 1",
    description: "req.query is now read-only",
    before: "req.query.page = 1",
    after: "const query = { ...req.query, page: 1 }",
    why: "req.query is now read-only. Writing to it quietly does nothing.",
  },
  {
    id: "C3",
    kind: "behavior",
    code: "express.urlencoded()",
    description: "Default changed to extended: false",
    before: "app.use(express.urlencoded())",
    after: "app.use(express.urlencoded({ extended: true }))",
    why: "The default changed to extended: false, so nested form fields stop parsing into objects.",
  },
];

export const RULE_BY_ID = new Map<string, RuleMeta>();
for (const rule of RULES) {
  RULE_BY_ID.set(rule.id, rule);
}

export const REMOVED_RULES = RULES.filter((rule) => rule.kind === "removed");
export const BEHAVIOR_RULES = RULES.filter((rule) => rule.kind === "behavior");

export const MIGRATION_GUIDE_URL = "https://expressjs.com/en/guide/migrating-5";
