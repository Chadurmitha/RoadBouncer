export interface IndianStateUT {
  state_code: string;
  state_ut_name: string;
  jurisdiction_type: string;
  region_zone: string;
  geofabrik_zone?: string;
  capital_city: string;
  center_lat: number;
  center_lon: number;
  road_network_coverage: "full_zone" | "corridor_sample" | "not_loaded";
  accident_stats_coverage?: string;
  loaded_road_segments?: number;
  loaded_hazards?: number;
  loaded_speed_limits?: number;
  latest_reported_accidents?: number;
  latest_reported_fatalities?: number;
  coverage_notes?: string;
}

export interface HazardRecord {
  issue_id: string;
  road_name: string;
  area_name?: string;
  city_name?: string;
  district_name?: string;
  state_code?: string;
  state_name?: string;
  region_zone?: string;
  latitude: number;
  longitude: number;
  damage_type:
    | "pothole"
    | "longitudinal_crack"
    | "transverse_crack"
    | "crocodile_crack"
    | "damaged_road_section"
    | "waterlogging"
    | "obstruction";
  severity: "low" | "moderate" | "high" | "critical" | "unknown";
  detection_date: string;
  source_type:
    | "official_record"
    | "field_survey"
    | "community_report"
    | "ai_reviewed"
    | "synthetic_demo";
  verification_status: "awaiting_verification" | "verified" | "rejected" | "needs_more_evidence";
  inspection_status: "Needs Inspection" | "Awaiting Verification" | "Inspection Completed";
  repair_status: "Repair Status Unknown" | "Repair Scheduled" | "Repair Confirmed";
  independent_report_count: number;
  computed_priority_score?: number;
  repair_transparency_note?: string;
  verification_notes?: string;
}

export interface SpeedLimitRecord {
  speed_limit_id: number;
  road_name_override?: string;
  road_name?: string;
  road_ref?: string;
  state_code?: string;
  state_name?: string;
  city_name?: string;
  applicable_speed_limit: number;
  unit: string;
  vehicle_category: string;
  source: string;
  verification_date?: string;
  validity_status: string;
  notes?: string;
  start_lat?: number;
  start_lon?: number;
  end_lat?: number;
  end_lon?: number;
  geometry?: {
    type: "LineString";
    coordinates: [number, number][]; // [lon, lat]
  } | null;
}

export interface AccidentRecord {
  state_code?: string;
  state_ut_name: string;
  jurisdiction_type?: string;
  data_year: number;
  publication_year: number;
  granularity: string;
  road_category: string;
  total_accidents: number;
  persons_killed: number;
  persons_injured?: number | null;
  notes?: string;
}

export interface AIDetectionBox {
  damage_class: string;
  display_label?: string;
  confidence: number;
  bbox_xyxy: [number, number, number, number];
}

export interface AIDetectionRecord {
  detection_id: string;
  image_storage_url?: string;
  image_url?: string;
  annotated_image_url?: string | null;
  storage_provider?: string;
  storage_notice?: string | null;
  model_name: string;
  model_mode?: string;
  weights_origin?: string;
  base_model?: string;
  eval_summary?: Record<string, number>;
  primary_damage_class?: string | null;
  max_confidence?: number | null;
  detections?: AIDetectionBox[];
  detections_json?: AIDetectionBox[];
  device_latitude?: number | null;
  device_longitude?: number | null;
  location_source: string;
  state_code?: string | null;
  state_name?: string | null;
  city_name?: string | null;
  road_name_input?: string | null;
  review_status: "pending_review" | "accepted" | "rejected" | "needs_verification";
  corrected_damage_class?: string | null;
  review_notes?: string | null;
  linked_issue_id?: string | null;
  created_at?: string;
}

export interface AuthUser {
  user_id: string;
  email: string;
  full_name: string;
  role: "driver" | "inspector" | "authority" | "admin";
  home_state_code?: string | null;
}

export interface IndiaSeedBundle {
  generated_at: string;
  provenance_notice: string;
  states_uts: IndianStateUT[];
  national_accidents: AccidentRecord[];
  state_accidents: AccidentRecord[];
  hazards: HazardRecord[];
  speed_limits: SpeedLimitRecord[];
  osm_maxspeed_sample_count: number;
}
