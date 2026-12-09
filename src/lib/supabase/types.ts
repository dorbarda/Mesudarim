export type ParticipantKind = "human" | "benchmark" | "bot" | "active_bot";
export type PortfolioStatus = "draft" | "submitted" | "locked";
export type AssetType = "equity" | "etf" | "crypto" | "index" | "fx";
export type PriceSource = "yahoo" | "sheets" | "manual";

export interface SeasonRow {
  id: string;
  year: number;
  max_stocks: number;
  max_weight: number;
  total_weight: number;
  h1_lock_at: string;
  h1_entry_date: string;
  h2_open_at: string;
  h2_lock_at: string;
  h2_entry_date: string;
  is_active: boolean;
}

export interface ProfileRow {
  id: string;
  email: string | null;
  display_name: string;
  avatar_url: string | null;
  is_admin: boolean;
  is_approved: boolean;
  created_at: string;
}

export interface ParticipantRow {
  id: string;
  season_id: string;
  user_id: string | null;
  name: string;
  kind: ParticipantKind;
  is_hidden?: boolean;
}

export interface TradeDiffItem {
  symbol: string;
  action: "buy" | "sell" | "increase" | "decrease";
  prevWeight: number;
  newWeight: number;
}

export interface DailyRebalanceRow {
  id: string;
  participant_id: string;
  effective_date: string;
  holdings: { symbol: string; weight: number }[];
  trades_diff: TradeDiffItem[];
  turnover: number;
  note: string;
  created_at: string;
  updated_at: string;
}

export interface AgentApiKeyRow {
  id: string;
  participant_id: string;
  label: string;
  key_prefix: string;
  is_active: boolean;
  last_used_at: string | null;
  created_at: string;
}

export interface PortfolioRow {
  id: string;
  participant_id: string;
  half: 1 | 2;
  status: PortfolioStatus;
  submitted_at: string | null;
  updated_at: string;
}

export interface InstrumentRow {
  symbol: string;
  name: string;
  exchange: string | null;
  currency: string;
  asset_type: AssetType;
  sector: string | null;
  industry: string | null;
  country: string | null;
  market_cap: number | null;
}

export interface HoldingRow {
  id: string;
  portfolio_id: string;
  symbol: string;
  weight: number;
}

export interface PriceRow {
  symbol: string;
  price_date: string;
  close: number;
  adj_close: number;
  manual_price: number | null;
  source: PriceSource;
}
