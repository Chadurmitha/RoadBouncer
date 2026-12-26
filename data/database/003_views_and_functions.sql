-- ==============================================================================
-- RoadBouncer – Database Migration & Spatial Views (003_views_and_functions.sql)
-- ==============================================================================

-- Transparent inspection-priority decision-support view (India-wide).
-- NOTE: Decision support ONLY; NOT a validated accident prediction model.
CREATE OR REPLACE VIEW vw_unmet_road_needs_queue AS
SELECT
    rh.issue_id,
    rh.road_name,
    rh.area_name,
    rh.city_name,
    rh.district_name,
    rh.state_code,
    rh.state_name,
    rh.region_zone,
    rh.latitude,
    rh.longitude,
    rh.damage_type,
    rh.severity,
    rh.source_type,
    rh.verification_status,
    rh.inspection_status,
    rh.repair_status,
    rh.independent_report_count,
    rh.detection_date,
    ROUND(
        LEAST(
            100.0,
            (CASE rh.severity
                WHEN 'critical' THEN 40
                WHEN 'high'     THEN 30
                WHEN 'moderate' THEN 20
                WHEN 'low'      THEN 10
                ELSE 15
            END)
            + LEAST(25, rh.independent_report_count * 5)
            + (CASE rh.verification_status
                WHEN 'verified'              THEN 20
                WHEN 'awaiting_verification' THEN 10
                WHEN 'needs_more_evidence'   THEN 8
                ELSE 0
            END)
            + (CASE rh.inspection_status
                WHEN 'Needs Inspection'      THEN 15
                WHEN 'Awaiting Verification' THEN 10
                ELSE 0
            END)
        )::numeric,
        2
    ) AS computed_priority_score,
    CASE
        WHEN rh.repair_status = 'Repair Status Unknown'
            THEN 'Repair information not yet available (does not imply neglect)'
        ELSE rh.repair_status
    END AS repair_transparency_note,
    rh.updated_at
FROM road_hazards rh
WHERE rh.verification_status <> 'rejected'
ORDER BY computed_priority_score DESC, rh.detection_date DESC;

-- State & UT coverage transparency view (explicitly distinguishes data availability)
CREATE OR REPLACE VIEW vw_india_state_coverage_summary AS
SELECT
    s.state_code,
    s.state_ut_name,
    s.jurisdiction_type,
    s.region_zone,
    s.geofabrik_zone,
    s.capital_city,
    s.center_lat,
    s.center_lon,
    s.road_network_coverage,
    s.accident_stats_coverage,
    COALESCE(rs.segment_count, 0) AS loaded_road_segments,
    COALESCE(hz.hazard_count, 0) AS loaded_hazards,
    COALESCE(sl.speed_limit_count, 0) AS loaded_speed_limits,
    COALESCE(ac.latest_year_accidents, 0) AS latest_reported_accidents,
    COALESCE(ac.latest_year_fatalities, 0) AS latest_reported_fatalities,
    s.coverage_notes
FROM indian_states_uts s
LEFT JOIN (
    SELECT state_name, COUNT(*) AS segment_count
    FROM road_segments
    GROUP BY state_name
) rs ON rs.state_name = s.state_ut_name
LEFT JOIN (
    SELECT state_name, COUNT(*) AS hazard_count
    FROM road_hazards
    WHERE verification_status <> 'rejected'
    GROUP BY state_name
) hz ON hz.state_name = s.state_ut_name
LEFT JOIN (
    SELECT state_name, COUNT(*) AS speed_limit_count
    FROM speed_limits
    GROUP BY state_name
) sl ON sl.state_name = s.state_ut_name
LEFT JOIN (
    SELECT DISTINCT ON (state_ut_name)
        state_ut_name,
        total_accidents AS latest_year_accidents,
        persons_killed AS latest_year_fatalities
    FROM accident_records
    ORDER BY state_ut_name, data_year DESC
) ac ON ac.state_ut_name = s.state_ut_name
WHERE s.state_code <> 'IN-ALL'
ORDER BY s.state_ut_name;

-- Spatial lookup helper: find hazards within radius_meters of any point in India
CREATE OR REPLACE FUNCTION fn_hazards_near_point(
    p_lon DOUBLE PRECISION,
    p_lat DOUBLE PRECISION,
    p_radius_meters DOUBLE PRECISION DEFAULT 500.0
)
RETURNS TABLE (
    issue_id UUID,
    road_name TEXT,
    city_name VARCHAR(120),
    state_name VARCHAR(120),
    damage_type VARCHAR(40),
    severity VARCHAR(20),
    source_type VARCHAR(40),
    verification_status VARCHAR(32),
    inspection_status VARCHAR(40),
    repair_status VARCHAR(40),
    distance_meters DOUBLE PRECISION
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        rh.issue_id,
        rh.road_name,
        rh.city_name,
        rh.state_name,
        rh.damage_type,
        rh.severity,
        rh.source_type,
        rh.verification_status,
        rh.inspection_status,
        rh.repair_status,
        ST_Distance(
            rh.geom,
            ST_SetSRID(ST_MakePoint(p_lon, p_lat), 4326)::geography
        ) AS distance_meters
    FROM road_hazards rh
    WHERE rh.verification_status <> 'rejected'
      AND ST_DWithin(
          rh.geom,
          ST_SetSRID(ST_MakePoint(p_lon, p_lat), 4326)::geography,
          p_radius_meters
      )
    ORDER BY distance_meters ASC;
END;
$$ LANGUAGE plpgsql STABLE;

-- Storage footprint monitor for staying safely within 500 MB / 1 GB / 2.2 GB hosted DB tiers
CREATE OR REPLACE VIEW vw_database_storage_budget AS
SELECT
    relname AS table_name,
    pg_size_pretty(pg_total_relation_size(relid)) AS total_size_pretty,
    ROUND(pg_total_relation_size(relid) / (1024.0 * 1024.0), 2) AS total_size_mb,
    n_live_tup AS estimated_rows
FROM pg_stat_user_tables
ORDER BY pg_total_relation_size(relid) DESC;
