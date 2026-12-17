export type MatchStatus = "scheduled" | "delayed" | "live" | "half_time" | "finished" | "postponed";
export type MatchStage = "group" | "round_of_16" | "quarter_final" | "semi_final" | "third_place" | "final";
export type EventType = "goal" | "penalty_goal" | "own_goal" | "yellow" | "red";

export interface Edition {
  id: string;
  name: string;
  venue: string | null;
  start_date: string | null;
  end_date: string | null;
  is_current: boolean;
  logo_url?: string | null;
  background_url?: string | null;
}

export interface Category {
  id: string;
  edition_id: string;
  name: string;
  short_name: string | null;
  min_age: number | null;
  max_age: number | null;
  half_length_minutes: number;
  break_minutes: number;
  badge_color: string;
  sort_order: number;
}

export interface MatchView {
  id: string;
  category_id: string;
  group_id: string | null;
  stage: MatchStage;
  code: string | null;
  home_entry_id: string | null;
  away_entry_id: string | null;
  home_placeholder: string | null;
  away_placeholder: string | null;
  /** Empty while the date is not decided: shown as "TBD". */
  planned_kickoff_at: string | null;
  original_kickoff_at: string | null;
  actual_kickoff_at: string | null;
  second_half_started_at: string | null;
  finished_at: string | null;
  status: MatchStatus;
  home_score: number;
  away_score: number;
  home_penalties: number | null;
  away_penalties: number | null;
  referee: string | null;
  notes: string | null;
  edition_id: string;
  category_name: string;
  category_short: string | null;
  badge_color: string;
  half_length_minutes: number;
  break_minutes: number;
  group_code: string | null;
  group_name: string | null;
  home_team_id: string | null;
  home_name: string;
  home_short: string | null;
  home_logo: string | null;
  away_team_id: string | null;
  away_name: string;
  away_short: string | null;
  away_logo: string | null;
  /** Minutes per half set on this match alone; empty when it uses its category's. half_length_minutes already takes it into account. */
  half_minutes?: number | null;
  /** YYYY-MM-DD in tournament time; empty for a match without a date. */
  match_day: string | null;
  /** 1 or 2 when the same two teams meet twice in this stage; empty otherwise, or on a database not yet upgraded. */
  leg?: number | null;
}

export interface MatchEventView {
  id: string;
  match_id: string;
  team_entry_id: string;
  player_id: string | null;
  assist_player_id: string | null;
  type: EventType;
  minute: number | null;
  player_name: string | null;
  assist_name: string | null;
  jersey_no: number | null;
}

export interface StandingRow {
  entry_id: string;
  team_id: string;
  category_id: string;
  group_id: string | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  goal_diff: number;
  points: number;
  name: string;
  short_name: string | null;
  logo_url: string | null;
  group_code: string | null;
  group_name: string | null;
  position: number;
  overall_position: number;
}

export interface EntryView {
  id: string;
  team_id: string;
  category_id: string;
  group_id: string | null;
  coach: string | null;
  name: string;
  short_name: string | null;
  logo_url: string | null;
  edition_id: string;
  category_name: string;
  category_short: string | null;
  badge_color: string;
  category_sort: number;
  group_code: string | null;
  group_name: string | null;
}

export interface SquadView {
  id: string;
  team_entry_id: string;
  player_id: string;
  jersey_no: number | null;
  is_captain: boolean;
  full_name: string;
  position: string | null;
  photo_url: string | null;
  dob: string | null;
  team_id: string;
  category_id: string;
}

export interface PlayerStatRow {
  category_id: string;
  player_id: string;
  team_entry_id: string;
  full_name: string;
  photo_url: string | null;
  team_id: string;
  team_name: string;
  logo_url: string | null;
  goals?: number;
  penalties?: number;
  assists?: number;
  yellows?: number;
  reds?: number;
}

export interface NewsItem {
  id: string;
  edition_id: string | null;
  category_id: string | null;
  team_id: string | null;
  match_id: string | null;
  type: "announcement" | "match_report" | "result" | "team_news";
  title: string;
  summary: string | null;
  body: string | null;
  cover_url: string | null;
  published_at: string;
}
