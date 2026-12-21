import { z } from "zod";

// The shape of AI-drafted rules. A draft is DATA only: it is saved as JSON for a
// human to read, never run, imported or used by the scanner.

export const DRAFT_KINDS = ["removed", "renamed", "signature-changed", "behavior-changed"] as const;

// Our real rules (lib/ruleMeta.ts) only have two kinds. This is how a draft kind maps onto them.
export const REAL_KIND_BY_DRAFT_KIND = {
  removed: "removed",
  renamed: "removed", // the old name no longer exists, so old code crashes
  "signature-changed": "removed", // the old way of calling it no longer works
  "behavior-changed": "behavior", // still runs, but does something different
} as const;

export const REVIEW_NOTE = "AI-drafted. Check every rule against the sources before turning it into a real rule.";

// One rule as the AI writes it. Lengths are checked here because Gemini doesn't enforce them.
export const aiRuleSchema = z.object({
  title: z.string().min(1).max(120),
  kind: z.enum(DRAFT_KINDS),
  oldApi: z.string().min(1).max(200), // the old code, e.g. "app.del(path, handler)"
  newApi: z.string().min(1).max(200).optional(),
  explanation: z.string().min(1).max(600),
  before: z.string().min(1).max(500).optional(), // a tiny code example, like our real rules have
  after: z.string().min(1).max(500).optional(),
  confidence: z.enum(["low", "medium", "high"]),
  sourceUrl: z.url(),
});

export const aiAnswerSchema = z.object({
  rules: z.array(aiRuleSchema).max(40),
});

export type AiRule = z.infer<typeof aiRuleSchema>;

// What we save: the AI's rule plus fields WE set (never the AI).
export const draftRuleSchema = aiRuleSchema.extend({
  id: z.string().regex(/^D\d+$/), // D1, D2…: can never clash with our real R1–R10 and C1–C3
  realKind: z.enum(["removed", "behavior"]),
  suggestedAutoFix: z.literal(false), // drafts are never auto-fixed
});

export type DraftRule = z.infer<typeof draftRuleSchema>;

export const draftSourceSchema = z.object({
  url: z.url(),
  title: z.string(),
  chars: z.number().int().nonnegative(), // how much of it was sent to the AI
  cut: z.boolean(), // true when only part of it was sent
});

export type DraftSource = z.infer<typeof draftSourceSchema>;

export const draftFileSchema = z.object({
  package: z.string(),
  fromVersion: z.string(),
  toVersion: z.string(),
  model: z.string(),
  createdAt: z.string(),
  note: z.literal(REVIEW_NOTE),
  inputCut: z.boolean(), // true when the text sent to the AI was shortened
  sources: z.array(draftSourceSchema),
  droppedRules: z.number().int().nonnegative(), // rules whose sourceUrl wasn't one we sent
  rules: z.array(draftRuleSchema),
});

export type DraftFile = z.infer<typeof draftFileSchema>;

// The JSON Schema Gemini gets, written by hand to stay within the subset it supports.
// zod (above) still checks everything, including the lengths Gemini ignores.
const text = { type: "string" };
export const AI_ANSWER_JSON_SCHEMA = {
  type: "object",
  properties: {
    rules: {
      type: "array", // no maxItems: Gemini refuses it as too complex. zod checks the limit of 40.
      items: {
        type: "object",
        properties: {
          title: text,
          kind: { type: "string", enum: [...DRAFT_KINDS] },
          oldApi: text,
          newApi: text,
          explanation: text,
          before: text,
          after: text,
          confidence: { type: "string", enum: ["low", "medium", "high"] },
          sourceUrl: text,
        },
        required: ["title", "kind", "oldApi", "explanation", "confidence", "sourceUrl"],
      },
    },
  },
  required: ["rules"],
};
