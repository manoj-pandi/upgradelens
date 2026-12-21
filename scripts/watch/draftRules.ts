import { aiAnswerSchema, AI_ANSWER_JSON_SCHEMA, REAL_KIND_BY_DRAFT_KIND, type AiRule, type DraftRule } from "./draftSchema";
import { buildRetryPrompt } from "./prompt";

// Turns Gemini's answer into checked draft rules. The answer is only ever PARSED as JSON
// and checked with zod. It is never run, eval'd or imported.

// Asks the model and returns its raw text. The real one is in gemini.ts; tests pass a fake.
export type GenerateJson = (prompt: string, schema: object) => Promise<string>;

type ParsedAnswer = { ok: true; rules: AiRule[] } | { ok: false; problem: string };

export const parseAnswer = (text: string): ParsedAnswer => {
  // In case the model wraps the JSON in a ``` block anyway.
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    return { ok: false, problem: "it wasn't valid JSON" };
  }
  const result = aiAnswerSchema.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    return { ok: false, problem: `${issue.path.join(".") || "answer"}: ${issue.message}` };
  }
  return { ok: true, rules: result.data.rules };
};

// One retry, then a clear failure.
export const askForRules = async (generate: GenerateJson, prompt: string): Promise<AiRule[]> => {
  const first = parseAnswer(await generate(prompt, AI_ANSWER_JSON_SCHEMA));
  if (first.ok) return first.rules;

  console.warn(`Gemini's answer couldn't be used (${first.problem}). Asking once more.`);
  const second = parseAnswer(await generate(buildRetryPrompt(prompt, first.problem), AI_ANSWER_JSON_SCHEMA));
  if (second.ok) return second.rules;
  throw new Error(`Gemini's answer still couldn't be used after one retry (${second.problem}). No draft was written.`);
};

// Drops rules that cite a URL we didn't send (the model made it up, or changed it),
// then adds the fields WE decide: the D1… ids, the real kind, and suggestedAutoFix: false.
export const finishRules = (aiRules: AiRule[], sentUrls: Set<string>) => {
  const kept = aiRules.filter((rule) => sentUrls.has(rule.sourceUrl));
  const rules: DraftRule[] = kept.map((rule, index) => ({
    ...rule,
    id: `D${index + 1}`,
    realKind: REAL_KIND_BY_DRAFT_KIND[rule.kind],
    suggestedAutoFix: false,
  }));
  return { rules: rules, dropped: aiRules.length - kept.length };
};
