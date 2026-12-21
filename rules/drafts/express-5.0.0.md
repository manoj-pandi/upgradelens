# AI-drafted rules: express 4.22.3 → 5.0.0

> ⚠️ **AI-drafted. Check every rule against the sources before turning it into a real rule.**
> Drafts are never used by the scanner. A real rule needs scanner code, tests, and an entry in `lib/ruleMeta.ts`.

- Model: `gemini-helium`, created 2026-12-21T07:34:38.059Z
- Rules: 36

## How draft kinds map to our rule kinds

| Draft kind | Real rule kind |
| --- | --- |
| removed | removed |
| renamed | removed |
| signature-changed | removed |
| behavior-changed | behavior |

## Rules

### D1 · app.del removed in favor of app.delete

- Kind: renamed → **removed** · Confidence: high
- Old: `app.del(path, handler)` · New: `app.delete(path, handler)`
- Before: `app.del('/items/:id', handler);`
- After: `app.delete('/items/:id', handler);`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

The app.del method has been removed in Express 5. Use app.delete instead.

### D2 · req.acceptsCharset renamed to req.acceptsCharsets

- Kind: renamed → **removed** · Confidence: high
- Old: `req.acceptsCharset()` · New: `req.acceptsCharsets()`
- Before: `req.acceptsCharset('utf-8');`
- After: `req.acceptsCharsets('utf-8');`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

The singular req.acceptsCharset method has been removed. Use req.acceptsCharsets instead.

### D3 · req.acceptsEncoding renamed to req.acceptsEncodings

- Kind: renamed → **removed** · Confidence: high
- Old: `req.acceptsEncoding()` · New: `req.acceptsEncodings()`
- Before: `req.acceptsEncoding('gzip');`
- After: `req.acceptsEncodings('gzip');`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

The singular req.acceptsEncoding method has been removed. Use req.acceptsEncodings instead.

### D4 · req.acceptsLanguage renamed to req.acceptsLanguages

- Kind: renamed → **removed** · Confidence: high
- Old: `req.acceptsLanguage()` · New: `req.acceptsLanguages()`
- Before: `req.acceptsLanguage('en');`
- After: `req.acceptsLanguages('en');`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

The singular req.acceptsLanguage method has been removed. Use req.acceptsLanguages instead.

### D5 · res.sendfile renamed to res.sendFile

- Kind: renamed → **removed** · Confidence: high
- Old: `res.sendfile(path)` · New: `res.sendFile(path)`
- Before: `res.sendfile('/path/to/file');`
- After: `res.sendFile('/path/to/file');`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

The lowercase res.sendfile method has been removed in Express 5. Use camelCase res.sendFile instead.

### D6 · express.query middleware removed

- Kind: removed → **removed** · Confidence: high
- Old: `express.query`
- Before: `app.use(express.query());`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

The express.query middleware has been removed in Express 5.

### D7 · req.param() removed

- Kind: removed → **removed** · Confidence: high
- Old: `req.param(name)` · New: `req.params, req.body, or req.query`
- Before: `const id = req.param('id');`
- After: `const id = req.params.id;`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.2

The req.param() method has been removed. Read values directly from req.params, req.body, or req.query instead.

### D8 · app.param(fn) signature removed

- Kind: removed → **removed** · Confidence: high
- Old: `app.param(fn)`
- Before: `app.param((name, option) => handler);`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.2

The app.param(fn) overload for adding custom param handlers without a parameter name has been removed.

### D9 · app.param(name, fn) no longer strips leading colon

- Kind: behavior-changed → **behavior** · Confidence: high
- Old: `app.param(':name', fn)` · New: `app.param('name', fn)`
- Before: `app.param(':id', handler);`
- After: `app.param('id', handler);`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.2

The leading colon character in name for app.param(name, fn) is no longer removed. Pass the parameter name without a leading colon.

### D10 · res.render callback is always asynchronous

- Kind: behavior-changed → **behavior** · Confidence: high
- Old: `res.render(view, locals, callback)`
- Before: `res.render('index', (err, html) => res.send(html));`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.2

The callback passed to res.render is now always called asynchronously, even when using synchronous view engines.

### D11 · req.host now includes port

- Kind: behavior-changed → **behavior** · Confidence: high
- Old: `req.host` · New: `req.hostname`
- Before: `const host = req.host;`
- After: `const host = req.hostname;`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

req.host now returns the full host including the port (hostname:port). Use req.hostname if you only want the hostname.

### D12 · req.query is now a getter

- Kind: behavior-changed → **behavior** · Confidence: high
- Old: `req.query`
- Before: `req.query = customQuery;`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

req.query is now a getter instead of a plain property on the request object. Code that reassigns or mutates req.query directly may behave differently or fail.

### D13 · res.json(status, obj) signature removed

- Kind: signature-changed → **removed** · Confidence: high
- Old: `res.json(status, obj)` · New: `res.status(status).json(obj)`
- Before: `res.json(201, { ok: true });`
- After: `res.status(201).json({ ok: true });`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.3

The res.json(status, obj) signature has been removed. Chain res.status(status) before res.json(obj) instead.

### D14 · res.json(obj, status) signature removed

- Kind: signature-changed → **removed** · Confidence: high
- Old: `res.json(obj, status)` · New: `res.status(status).json(obj)`
- Before: `res.json({ ok: true }, 201);`
- After: `res.status(201).json({ ok: true });`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

The res.json(obj, status) signature has been removed. Chain res.status(status) before res.json(obj) instead.

### D15 · res.jsonp(status, obj) signature removed

- Kind: signature-changed → **removed** · Confidence: high
- Old: `res.jsonp(status, obj)` · New: `res.status(status).jsonp(obj)`
- Before: `res.jsonp(201, { ok: true });`
- After: `res.status(201).jsonp({ ok: true });`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.3

The res.jsonp(status, obj) signature has been removed. Chain res.status(status) before res.jsonp(obj) instead.

### D16 · res.jsonp(obj, status) signature removed

- Kind: signature-changed → **removed** · Confidence: high
- Old: `res.jsonp(obj, status)` · New: `res.status(status).jsonp(obj)`
- Before: `res.jsonp({ ok: true }, 201);`
- After: `res.status(201).jsonp({ ok: true });`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

The res.jsonp(obj, status) signature has been removed. Chain res.status(status) before res.jsonp(obj) instead.

### D17 · res.vary() without arguments removed

- Kind: signature-changed → **removed** · Confidence: high
- Old: `res.vary()` · New: `res.vary(field)`
- Before: `res.vary();`
- After: `res.vary('Origin');`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.3

Calling res.vary() with no arguments has been removed. Provide a header field name as an argument.

### D18 · res.redirect(url, status) signature removed

- Kind: signature-changed → **removed** · Confidence: high
- Old: `res.redirect(url, status)` · New: `res.redirect(status, url)`
- Before: `res.redirect('/home', 301);`
- After: `res.redirect(301, '/home');`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.6

The res.redirect(url, status) argument order has been removed. Pass the status code first as res.redirect(status, url).

### D19 · res.send(status, body) signature removed

- Kind: signature-changed → **removed** · Confidence: high
- Old: `res.send(status, body)` · New: `res.status(status).send(body)`
- Before: `res.send(404, 'Not found');`
- After: `res.status(404).send('Not found');`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.6

The res.send(status, body) signature has been removed. Use res.status(status).send(body) instead.

### D20 · res.send(body, status) signature removed

- Kind: signature-changed → **removed** · Confidence: high
- Old: `res.send(body, status)` · New: `res.status(status).send(body)`
- Before: `res.send('Not found', 404);`
- After: `res.status(404).send('Not found');`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

The res.send(body, status) signature has been removed. Use res.status(status).send(body) instead.

### D21 · res.send(status) signature removed

- Kind: signature-changed → **removed** · Confidence: high
- Old: `res.send(status)` · New: `res.sendStatus(status)`
- Before: `res.send(200);`
- After: `res.sendStatus(200);`
- Source: https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1

The res.send(status) signature for sending a status code alone has been removed. Use res.sendStatus(status) instead.

### D22 · Default query parser setting changed to simple

- Kind: behavior-changed → **behavior** · Confidence: high
- Old: `query parser setting`
- After: `app.set('query parser', 'extended');`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0-beta.1

Express 5 changes the default 'query parser' setting to 'simple'. Code relying on extended query string parsing must explicitly configure the setting.

### D23 · req.body no longer always initialized to {}

- Kind: behavior-changed → **behavior** · Confidence: high
- Old: `req.body`
- Before: `const name = req.body.name;`
- After: `const name = req.body?.name;`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0-beta.1

In body-parser v2 included with Express 5, req.body is no longer always initialized to an empty object {}. Code that reads properties from req.body without checking it first may throw.

### D24 · urlencoded body parser defaults extended to false

- Kind: behavior-changed → **behavior** · Confidence: high
- Old: `express.urlencoded()` · New: `express.urlencoded({ extended: true })`
- Before: `app.use(express.urlencoded());`
- After: `app.use(express.urlencoded({ extended: true }));`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0-beta.1

The urlencoded parser now defaults the extended option to false. Set extended: true explicitly if your app expects extended URL-encoded parsing.

### D25 · dotfiles option default changed to ignore

- Kind: behavior-changed → **behavior** · Confidence: high
- Old: `dotfiles option (send / serve-static)`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0-beta.1

Both send and serve-static now default the dotfiles option to 'ignore'. Code expecting dotfiles to be served or handled differently must set dotfiles explicitly.

### D26 · hidden option removed in send and serve-static

- Kind: removed → **removed** · Confidence: high
- Old: `hidden option (send / serve-static)` · New: `dotfiles option`
- Before: `{ hidden: true }`
- After: `{ dotfiles: 'allow' }`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0-beta.1

The hidden option has been removed in send and serve-static. Use the dotfiles option instead.

### D27 · Special * path segment behavior removed

- Kind: removed → **removed** · Confidence: high
- Old: `* route path segment`
- Before: `app.get('*', handler);`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0-beta.1

The special '*' path segment behavior has been removed in the router used by Express 5.

### D28 · Named matching groups no longer accessible by position in req.params

- Kind: behavior-changed → **behavior** · Confidence: high
- Old: `req.params[0]`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0-beta.1

Named matching groups in routes are no longer available by numeric index in req.params. Access them by their parameter name instead.

### D29 · Route regular expressions only allowed in matching groups

- Kind: signature-changed → **removed** · Confidence: high
- Old: `inline regex in route path`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0-beta.1

Regular expressions in route paths can only be used inside a matching group in Express 5's router.

### D30 · Matching group expressions must use RegExp syntax

- Kind: behavior-changed → **behavior** · Confidence: high
- Old: `route matching group expression`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0-beta.1

Matching group expressions in Express 5's router are strictly RegExp syntax.

### D31 · router.process_params internalized

- Kind: removed → **removed** · Confidence: high
- Old: `router.process_params()`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0-beta.1

The private router.process_params method has been internalized in router v2 and is no longer exposed.

### D32 · Sub-expression regex patterns removed in route paths

- Kind: removed → **removed** · Confidence: high
- Old: `path-to-regexp sub-expression regex`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0

Express 5 updated to path-to-regexp@8.x, removing sub-expression regex patterns in route paths for ReDoS mitigation.

### D33 · res.clearCookie() ignores expires and maxAge options

- Kind: behavior-changed → **behavior** · Confidence: high
- Old: `res.clearCookie(name, { expires, maxAge })`
- Before: `res.clearCookie('sid', { maxAge: 1000 });`
- After: `res.clearCookie('sid');`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0

res.clearCookie() now ignores options.expires and options.maxAge. Passing these options no longer affects cookie clearing behavior.

### D34 · Invalid status codes now throw errors

- Kind: behavior-changed → **behavior** · Confidence: high
- Old: `invalid status code`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0

Express 5 throws an error when given invalid status codes instead of allowing them.

### D35 · back magic string removed

- Kind: removed → **removed** · Confidence: medium
- Old: `'back' magic string`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0

The 'back' magic string has been deleted in Express 5.

### D36 · Various app properties use null-prototype objects

- Kind: behavior-changed → **behavior** · Confidence: medium
- Old: `app properties`
- Source: https://github.com/expressjs/express/releases/tag/v5.0.0

Express 5 uses objects with a null prototype for various app properties, so Object.prototype methods like hasOwnProperty will not exist on them.

## Sources

Only this public text was sent to the AI.

- [Type definitions: @types/express 4.17.25 → 5.0.6](https://cdn.jsdelivr.net/npm/@types/express@5.0.6/index.d.ts): 184 characters
- [Type definitions: @types/express-serve-static-core 4.19.9 → 5.1.5](https://cdn.jsdelivr.net/npm/@types/express-serve-static-core@5.1.5/index.d.ts): 273 characters
- [Release notes v5.0.0](https://github.com/expressjs/express/releases/tag/v5.0.0): 8949 characters
- [Release notes v5.0.0-beta.3](https://github.com/expressjs/express/releases/tag/v5.0.0-beta.3): 93 characters
- [Release notes 5.0.0-beta.2](https://github.com/expressjs/express/releases/tag/5.0.0-beta.2): 7390 characters
- [Release notes v5.0.0-beta.1](https://github.com/expressjs/express/releases/tag/v5.0.0-beta.1): 1511 characters
- [Release notes 5.0.0-alpha.8](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.8): 105 characters
- [Release notes 5.0.0-alpha.7](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.7): 764 characters
- [Release notes 5.0.0-alpha.6](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.6): 327 characters
- [Release notes 5.0.0-alpha.5](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.5): 103 characters
- [Release notes 5.0.0-alpha.4](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.4): 478 characters
- [Release notes 5.0.0-alpha.3](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.3): 529 characters
- [Release notes 5.0.0-alpha.2](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.2): 473 characters
- [Release notes 5.0.0-alpha.1](https://github.com/expressjs/express/releases/tag/5.0.0-alpha.1): 774 characters
