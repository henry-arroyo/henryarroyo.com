/** Shared names, kept apart from the schema so the browser never downloads the validator. */
export const LENSES = ["explorer", "professional", "engineer", "musician", "thinker", "performer"] as const;
export const DOMAINS = ["technology", "leadership", "music", "security", "curiosity", "the-lab"] as const;
export const KINDS = ["domain", "idea", "experience", "essay", "question", "project", "experiment", "recording"] as const;
export const RELATIONS = ["evidence", "perspective", "analogy", "question", "speculation"] as const;

export type Lens = (typeof LENSES)[number];
export type Domain = (typeof DOMAINS)[number];
export type Kind = (typeof KINDS)[number];
export type Relation = (typeof RELATIONS)[number];
