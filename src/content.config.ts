import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { nodeSchema } from "./lib/schema.ts";

export const collections = {
  nodes: defineCollection({
    loader: glob({ base: "./src/content/nodes", pattern: "**/*.md", retainBody: false }),
    schema: nodeSchema,
  }),
};
