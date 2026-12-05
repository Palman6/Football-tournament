// Settings shared by the stats page (server) and its leaderboards (browser), so both rank the same way.

/** How many rows a leaderboard shows at a time. */
export const PAGE_SIZE = 10;

export type Metric = "goals" | "assists" | "yellows" | "reds";

/** Where each leaderboard reads from and how it is ranked. The stats page uses the same settings for the first ten. */
export const METRICS: Record<Metric, { view: string; unit: string; ties: string[] }> = {
  goals: { view: "v_top_scorers", unit: "goals", ties: ["penalties", "full_name"] },
  assists: { view: "v_top_assists", unit: "assists", ties: ["full_name"] },
  yellows: { view: "v_discipline", unit: "yellow cards", ties: ["full_name"] },
  reds: { view: "v_discipline", unit: "red cards", ties: ["full_name"] },
};
