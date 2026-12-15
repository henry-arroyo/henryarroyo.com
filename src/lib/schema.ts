import { z } from "astro/zod";

import { DOMAINS, KINDS, LENSES, RELATIONS } from "./vocabulary.ts";

export * from "./vocabulary.ts";

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "IDs are lowercase words joined by hyphens");
const month = z.string().regex(/^\d{4}(-\d{2})?$/, "Use YYYY or YYYY-MM");

const stepSchema = z.object({ title: z.string(), start: month, end: month.optional() });

export const nodeSchema = z.strictObject({
  id,
  kind: z.enum(KINDS),
  title: z.string().min(1),
  /** Short form for map labels when the title is long. */
  label: z.string().optional(),
  summary: z.string().min(20, "Summaries appear in search and on the map; write a real sentence"),
  domains: z.array(z.enum(DOMAINS)).min(1),
  lenses: z.array(z.enum(LENSES)).min(1),
  status: z.enum(["published", "draft", "private"]),
  /** Stable position in the 1000 × 700 chart. z is depth, used for parallax and the 3D view. */
  map: z.strictObject({
    x: z.number().min(0).max(1000),
    y: z.number().min(0).max(700),
    z: z.number().min(-1).max(1),
    side: z.enum(["right", "left", "above", "below"]).default("right"),
  }),
  organization: z.string().optional(),
  start: month.optional(),
  end: month.optional(),
  steps: z.array(stepSchema).optional(),
  /** Where the facts came from. Build-time only: never rendered or sent to the browser. */
  provenance: z.string().min(1),
  /** For recordings: the public SoundCloud page, and the running time to show beside it. */
  soundcloud: z.string().regex(/^https:\/\/soundcloud\.com\/[\w-]+\/[\w-]+$/, "Paste the track’s address, like https://soundcloud.com/name/track").optional(),
  length: z.string().regex(/^\d+:\d{2}$/, "Use minutes and seconds, like 0:43").optional(),
  /** Set by the editor once Henry has read and approved the words. Never published. */
  reviewed: z.boolean().optional(),
  /** For questions: the current view and what argues hardest against it. */
  view: z.string().optional(),
  objection: z.string().optional(),
  order: z.number().default(100),
});

export const edgeSchema = z.strictObject({
  id,
  from: id,
  to: id,
  label: z.string().min(1),
  relation: z.enum(RELATIONS),
  explanation: z.string().min(40, "Every public connection needs a meaningful explanation"),
  playable: z.boolean(),
  /** Optional deeper reading offered when the connection is crossed in the game. */
  reading: id.optional(),
});

export const challengeSchema = z.strictObject({
  id,
  from: id,
  to: id,
  moves: z.number().int().min(2).max(6),
  note: z.string().optional(),
});

export type NodeData = z.infer<typeof nodeSchema>;
export type Edge = z.infer<typeof edgeSchema>;
export type Challenge = z.infer<typeof challengeSchema>;
