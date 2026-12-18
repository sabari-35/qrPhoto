export type MatchPreset = "strict" | "balanced" | "inclusive";

export const MATCH_THRESHOLDS: Record<MatchPreset, number> = {
  strict: 0.48,
  balanced: 0.56,
  inclusive: 0.62,
};

export interface EventRecord {
  id: string;
  photographer_id: string;
  slug: string;
  title: string;
  venue: string | null;
  event_date: string | null;
  has_pin: boolean;
  match_threshold: number;
  live_mode: boolean;
  allow_zip: boolean;
  expires_at: string;
  created_at: string;
  photo_count?: number;
  face_count?: number;
  guest_count?: number;
  storage_bytes?: number;
}

export interface MatchedPhoto {
  photo_id: string;
  distance: number;
  confidence: number;
  thumb_url: string;
  hd_url: string;
  original_name: string | null;
  width: number | null;
  height: number | null;
  created_at: string;
}

export interface ExtractedFace {
  embedding: number[];
  detScore: number;
  bbox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}
