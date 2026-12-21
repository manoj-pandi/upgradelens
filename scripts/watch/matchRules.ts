// Compares a draft with our real rules by a simple API name, to see how good AI drafts are.
// Plain counts only: matched, missed and extra. No scores.

export interface NamedRule {
  id: string;
  api: string; // a draft's oldApi, or a real rule's code
}

// The method or property name a rule is about:
//   "app.del()" → "del", "req.acceptsCharset() & co." → "acceptscharset",
//   "res.send(body, status)" → "send", "express.urlencoded()" → "urlencoded".
// Lowercase, so "res.sendfile" and "res.sendFile" count as the same name.
// null when there is no name, e.g. a route path pattern like '/files/*'.
export const apiName = (text: string): string | null => {
  const chain = text.match(/[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+/);
  if (chain) return chain[0].split(".")[1].toLowerCase();
  const call = text.match(/([A-Za-z_$][\w$]*)\s*\(/);
  return call ? call[1].toLowerCase() : null;
};

export interface Comparison {
  matches: { draftId: string; realIds: string[] }[]; // a draft can match several real rules (R6 and R7 are both "send")
  missed: NamedRule[]; // real rules no draft matched
  extra: NamedRule[]; // drafts that match no real rule
  unnamed: NamedRule[]; // real rules without a name to match on (check those by hand)
}

export const compareRules = (drafts: NamedRule[], realRules: NamedRule[]): Comparison => {
  const matches: Comparison["matches"] = [];
  const extra: NamedRule[] = [];
  const matchedRealIds = new Set<string>();

  for (const draft of drafts) {
    const name = apiName(draft.api);
    const realIds = realRules.filter((rule) => name !== null && apiName(rule.api) === name).map((rule) => rule.id);
    if (realIds.length === 0) {
      extra.push(draft);
    } else {
      matches.push({ draftId: draft.id, realIds: realIds });
      realIds.forEach((id) => matchedRealIds.add(id));
    }
  }

  const unnamed = realRules.filter((rule) => apiName(rule.api) === null);
  const missed = realRules.filter((rule) => !matchedRealIds.has(rule.id) && apiName(rule.api) !== null);
  return { matches, missed, extra, unnamed };
};
