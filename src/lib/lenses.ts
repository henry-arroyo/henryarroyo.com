import type { Domain, Kind, Lens, Relation } from "./schema.ts";

export const lensInfo: Record<Lens, { name: string; line: string }> = {
  explorer: { name: "Explorer", line: "The whole map, and how things connect" },
  professional: { name: "Professional", line: "Roles, dates and leadership" },
  engineer: { name: "Engineer", line: "Systems, constraints and what happened" },
  musician: { name: "Musician", line: "The trombone, and where it went" },
  thinker: { name: "Thinker", line: "Open questions, argued both ways" },
  performer: { name: "Performer", line: "Cross the map in a few moves" },
};

export const domainInfo: Record<Domain, string> = {
  technology: "Technology",
  leadership: "Leadership",
  music: "Music",
  security: "Security",
  curiosity: "Curiosity",
  "the-lab": "The Lab",
};

/** Kind decides the first part of a canonical URL. */
export const kindInfo: Record<Kind, { one: string; many: string; section: string }> = {
  domain: { one: "Subject", many: "Subjects", section: "subjects" },
  essay: { one: "Story", many: "Stories", section: "stories" },
  question: { one: "Question", many: "Questions", section: "questions" },
  experience: { one: "Role", many: "Roles", section: "work" },
  project: { one: "Lab project", many: "Lab projects", section: "lab" },
  idea: { one: "Idea", many: "Ideas", section: "ideas" },
  experiment: { one: "Experiment", many: "Experiments", section: "experiments" },
  recording: { one: "Recording", many: "Recordings", section: "recordings" },
};

/** What kind of claim a connection makes, in plain words. */
export const relationInfo: Record<Relation, { name: string; line: string }> = {
  evidence: { name: "Fact", line: "Something that happened, or is generally known" },
  perspective: { name: "Personal view", line: "How Henry sees it" },
  analogy: { name: "Analogy", line: "A likeness, with limits" },
  question: { name: "Open question", line: "Not settled" },
  speculation: { name: "Speculation", line: "A guess, labeled as one" },
};

export const pathOf = (node: { kind: Kind; id: string }) => `/${kindInfo[node.kind].section}/${node.id}/`;

export const LINKEDIN = "https://www.linkedin.com/in/henryarroyo/";
