import type { Challenge, Edge } from "./schema.ts";
import { edgesOf, otherEnd } from "./graph.ts";

type GameEdge = Pick<Edge, "id" | "from" | "to" | "playable">;

/** A run is the challenge plus the nodes visited so far. Everything else is derived. */
export interface Run {
  challenge: Challenge;
  path: string[];
}

export const startRun = (challenge: Challenge): Run => ({ challenge, path: [challenge.from] });
export const here = (run: Run) => run.path[run.path.length - 1] as string;
export const movesLeft = (run: Run) => run.challenge.moves - (run.path.length - 1);
export const isWon = (run: Run) => here(run) === run.challenge.to;
export const isStuck = (run: Run) => !isWon(run) && movesLeft(run) <= 0;

export const choices = <T extends GameEdge>(run: Run, edges: readonly T[]): T[] =>
  isWon(run) || isStuck(run) ? [] : edgesOf(edges, here(run)).filter((e) => e.playable);

/** Returns the same run when the move is not legal. */
export function move(run: Run, to: string, edges: readonly GameEdge[]): Run {
  const legal = choices(run, edges).some((e) => otherEnd(e, here(run)) === to);
  return legal ? { ...run, path: [...run.path, to] } : run;
}

export const undo = (run: Run): Run => (run.path.length > 1 ? { ...run, path: run.path.slice(0, -1) } : run);

/** Rebuild a saved run move by move. Any step the current graph no longer allows discards it. */
export function restoreRun(saved: unknown, challenges: readonly Challenge[], edges: readonly GameEdge[]): Run | null {
  if (typeof saved !== "object" || saved === null) return null;
  const { challengeId, path } = saved as { challengeId?: unknown; path?: unknown };
  const challenge = challenges.find((c) => c.id === challengeId);
  if (!challenge || !Array.isArray(path) || path[0] !== challenge.from) return null;
  let run = startRun(challenge);
  for (const step of path.slice(1)) {
    const next = typeof step === "string" ? move(run, step, edges) : run;
    if (next === run) return null;
    run = next;
  }
  return run;
}
