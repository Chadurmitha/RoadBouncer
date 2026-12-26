-- ==============================================================================
-- RoadBouncer – PostgreSQL + PostGIS Core Schema (001_initial_schema.sql)
-- India-Wide Smart Road Safety & Infrastructure Intelligence System
-- Team: infinityLoop | Sri Krishna Deemed to be University
--
-- Requirements:
--   - PostgreSQL 15+ with PostGIS 3.x extension
--   - Compatible with Supabase PostgreSQL and Neon PostgreSQL
--
-- India-Wide Design Guarantees:
--   1. Supports all 28 Indian States and 8 Union Territories via indian_states_uts.
--   2. Tracks per-state data coverage transparently without assuming uniform coverage.
--   3. Preserves state, district, city, road name, and coordinates across India.
--   4. Distinguishes real data, community reports, synthetic demos, and unverified
--      AI predictions via explicit source_type & verification_status.
--   5. Represents unknown repair info as 'Repair Status Unknown' (never neglect).
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ------------------------------------------------------------------------------
-- 0. All Indian States & Union Territories (36 jurisdictions + All India)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS indian_states_uts (
    state_code          VARCHAR(10) PRIMARY KEY, -- Official ISO 3166-2:IN suffix (e.g., IN-DL, IN-MH, IN-TN)
    state_ut_name       VARCHAR(120) UNIQUE NOT NULL,
    jurisdiction_type   VARCHAR(20) NOT NULL CHECK (jurisdiction_type IN ('State', 'Union Territory', 'National')),
    region_zone         VARCHAR(32) NOT NULL CHECK (
                            region_zone IN (
                                'Northern', 'Southern', 'Eastern',
                                'Western', 'Central', 'North-Eastern', 'All India'
                            )
                        ),
    geofabrik_zone      VARCHAR(40),             -- northern-zone, southern-zone, etc.
    capital_city        VARCHAR(100),
    center_lat          DOUBLE PRECISION NOT NULL,
    center_lon          DOUBLE PRECISION NOT NULL,
    road_network_coverage VARCHAR(32) NOT NULL DEFAULT 'not_loaded' CHECK (
                            road_network_coverage IN ('full_zone', 'corridor_sample', 'not_loaded')
                        ),
    accident_stats_coverage VARCHAR(32) NOT NULL DEFAULT 'official_annual' CHECK (
                            accident_stats_coverage IN ('official_annual', 'not_loaded')
                        ),
    coverage_notes      TEXT,
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 1. Data Sources Registry (provenance, licence, coverage, limitations)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS data_sources (
    source_id           SERIAL PRIMARY KEY,
    source_code         VARCHAR(64) UNIQUE NOT NULL,
    source_name         TEXT NOT NULL,
    source_category     VARCHAR(40) NOT NULL CHECK (
                            source_category IN (
                                'road_network', 'rural_roads', 'ai_dataset',
                                'accident_stats', 'speed_limit', 'hazard_report',
                                'synthetic_demo'
                            )
                        ),
    source_url          TEXT,
    licence             TEXT NOT NULL,
    attribution_text    TEXT NOT NULL,
    publication_year    INTEGER,
    coverage_notes      TEXT,
    limitations_notes   TEXT,
    is_official         BOOLEAN NOT NULL DEFAULT FALSE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 2. Users & Roles (Driver, Reviewer/Inspector, Government Authority, Admin)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS roles (
    role_id             SERIAL PRIMARY KEY,
    role_name           VARCHAR(32) UNIQUE NOT NULL CHECK (
                            role_name IN ('driver', 'inspector', 'authority', 'admin')
                        ),
    description         TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
    user_id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email               VARCHAR(255) UNIQUE NOT NULL,
    full_name           VARCHAR(150) NOT NULL,
    password_hash       TEXT NOT NULL,
    role_id             INTEGER NOT NULL REFERENCES roles(role_id),
    home_state_code     VARCHAR(10) REFERENCES indian_states_uts(state_code),
    organisation        TEXT,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 3. Road Segments (India-Wide Multi-State OSM / GeoSadak / Verified Corridors)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS road_segments (
    road_segment_id     BIGSERIAL PRIMARY KEY,
    external_id         VARCHAR(128), -- e.g. 'osm:way/123456' or PMGSY road code
    road_name           TEXT,
    road_ref            VARCHAR(64),  -- e.g. 'NH48', 'NH44', 'NH544'
    highway_class       VARCHAR(64),  -- motorway, trunk, primary, secondary, rural_drrp, etc.
    surface_type        VARCHAR(64),
    lanes               INTEGER,
    oneway              BOOLEAN,
    state_code          VARCHAR(10) REFERENCES indian_states_uts(state_code),
    state_name          VARCHAR(120),
    district_name       VARCHAR(120),
    city_name           VARCHAR(120),
    region_zone         VARCHAR(32),
    is_rural_pmgsy      BOOLEAN NOT NULL DEFAULT FALSE,
    source_id           INTEGER REFERENCES data_sources(source_id),
    raw_tags            JSONB DEFAULT '{}'::jsonb,
    geom                GEOMETRY(LineString, 4326) NOT NULL,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (external_id, source_id)
);

CREATE INDEX IF NOT EXISTS idx_road_segments_geom
    ON road_segments USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_road_segments_state
    ON road_segments (state_name, district_name, city_name);
CREATE INDEX IF NOT EXISTS idx_road_segments_highway_class
    ON road_segments (highway_class);
CREATE INDEX IF NOT EXISTS idx_road_segments_ref
    ON road_segments (road_ref);

-- ------------------------------------------------------------------------------
-- 4. Speed Limits (Verified road-specific limits only; never fabricated defaults)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS speed_limits (
    speed_limit_id          BIGSERIAL PRIMARY KEY,
    road_segment_id         BIGINT REFERENCES road_segments(road_segment_id) ON DELETE CASCADE,
    road_name_override      TEXT,
    state_code              VARCHAR(10) REFERENCES indian_states_uts(state_code),
    state_name              VARCHAR(120),
    district_name           VARCHAR(120),
    city_name               VARCHAR(120),
    applicable_speed_limit  INTEGER NOT NULL CHECK (applicable_speed_limit BETWEEN 5 AND 160),
    unit                    VARCHAR(10) NOT NULL DEFAULT 'km/h',
    vehicle_category        VARCHAR(40) NOT NULL DEFAULT 'M1_passenger_car',
    source                  TEXT NOT NULL,
    source_id               INTEGER REFERENCES data_sources(source_id),
    verification_date       DATE,
    validity_status         VARCHAR(32) NOT NULL DEFAULT 'pending_verification' CHECK (
                                validity_status IN (
                                    'verified_posted',
                                    'verified_osm_tag',
                                    'demo_verified',
                                    'pending_verification',
                                    'expired_or_superseded'
                                )
                            ),
    notes                   TEXT,
    geom                    GEOMETRY(LineString, 4326),
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_speed_limits_segment
    ON speed_limits (road_segment_id);
CREATE INDEX IF NOT EXISTS idx_speed_limits_state
    ON speed_limits (state_name, city_name);
CREATE INDEX IF NOT EXISTS idx_speed_limits_geom
    ON speed_limits USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_speed_limits_validity
    ON speed_limits (validity_status);

-- ------------------------------------------------------------------------------
-- 5. Road Hazards (India-Wide; Shared by Driver Safety & Government Modules)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS road_hazards (
    issue_id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    road_segment_id         BIGINT REFERENCES road_segments(road_segment_id) ON DELETE SET NULL,
    road_name               TEXT NOT NULL,
    area_name               TEXT,
    city_name               VARCHAR(120),
    district_name           VARCHAR(120),
    state_code              VARCHAR(10) REFERENCES indian_states_uts(state_code),
    state_name              VARCHAR(120),
    region_zone             VARCHAR(32),
    latitude                DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude               DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    geom                    GEOGRAPHY(Point, 4326) GENERATED ALWAYS AS (
                                ST_SetSRID(ST_MakePoint(longitude, latitude), 4326)::geography
                            ) STORED,
    damage_type             VARCHAR(40) NOT NULL CHECK (
                                damage_type IN (
                                    'pothole',
                                    'longitudinal_crack',
                                    'transverse_crack',
                                    'crocodile_crack',
                                    'damaged_road_section',
                                    'waterlogging',
                                    'obstruction'
                                )
                            ),
    severity                VARCHAR(20) NOT NULL DEFAULT 'unknown' CHECK (
                                severity IN ('low', 'moderate', 'high', 'critical', 'unknown')
                            ),
    detection_date          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    source_type             VARCHAR(40) NOT NULL CHECK (
                                source_type IN (
                                    'official_record',
                                    'field_survey',
                                    'community_report',
                                    'ai_reviewed',
                                    'synthetic_demo'
                                )
                            ),
    source_id               INTEGER REFERENCES data_sources(source_id),
    verification_status     VARCHAR(32) NOT NULL DEFAULT 'awaiting_verification' CHECK (
                                verification_status IN (
                                    'awaiting_verification',
                                    'verified',
                                    'rejected',
                                    'needs_more_evidence'
                                )
                            ),
    -- Unmet Road Needs lifecycle statuses
    inspection_status       VARCHAR(40) NOT NULL DEFAULT 'Needs Inspection' CHECK (
                                inspection_status IN (
                                    'Needs Inspection',
                                    'Awaiting Verification',
                                    'Inspection Completed'
                                )
                            ),
    repair_status           VARCHAR(40) NOT NULL DEFAULT 'Repair Status Unknown' CHECK (
                                repair_status IN (
                                    'Repair Status Unknown',
                                    'Repair Scheduled',
                                    'Repair Confirmed'
                                )
                            ),
    independent_report_count INTEGER NOT NULL DEFAULT 1 CHECK (independent_report_count >= 1),
    priority_score          NUMERIC(5,2), -- Transparent decision-support score (0-100)
    verification_notes      TEXT,
    created_by              UUID REFERENCES users(user_id) ON DELETE SET NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_road_hazards_geom
    ON road_hazards USING GIST (geom);
CREATE INDEX IF NOT EXISTS idx_road_hazards_location_meta
    ON road_hazards (state_name, district_name, city_name);
CREATE INDEX IF NOT EXISTS idx_road_hazards_status
    ON road_hazards (verification_status, inspection_status, repair_status);
CREATE INDEX IF NOT EXISTS idx_road_hazards_damage_type
    ON road_hazards (damage_type);

-- ------------------------------------------------------------------------------
-- 6. Accident Statistics (MoRTH / data.gov.in — All States, UTs & National)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS accident_records (
    accident_record_id      BIGSERIAL PRIMARY KEY,
    source_id               INTEGER REFERENCES data_sources(source_id),
    publication_year        INTEGER NOT NULL,
    data_year               INTEGER NOT NULL,
    granularity             VARCHAR(32) NOT NULL CHECK (
                                granularity IN ('national', 'state_ut', 'million_plus_city', 'district', 'corridor')
                            ),
    state_code              VARCHAR(10) REFERENCES indian_states_uts(state_code),
    state_ut_name           VARCHAR(120) NOT NULL,
    city_or_district        VARCHAR(120),
    road_category           VARCHAR(80),
    total_accidents         INTEGER,
    fatal_accidents         INTEGER,
    persons_killed          INTEGER,
    persons_injured         INTEGER,
    grievous_injuries       INTEGER,
    minor_injuries          INTEGER,
    overspeeding_accidents  INTEGER,
    pothole_related_accidents INTEGER,
    -- Coordinates are NULL for aggregate state/city publications (never invented)
    latitude                DOUBLE PRECISION CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
    longitude               DOUBLE PRECISION CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
    geom                    GEOGRAPHY(Point, 4326),
    notes                   TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_accident_records_year_state
    ON accident_records (data_year, state_ut_name);

-- ------------------------------------------------------------------------------
-- 7. AI Detection Results (Never auto-promoted to verified public hazards)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ai_detection_results (
    detection_id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    uploaded_by             UUID REFERENCES users(user_id) ON DELETE SET NULL,
    image_storage_url       TEXT NOT NULL,
    annotated_image_url     TEXT,
    image_sha256            CHAR(64),
    image_mime_type         VARCHAR(64) NOT NULL,
    image_size_bytes        INTEGER NOT NULL CHECK (image_size_bytes > 0),
    model_name              VARCHAR(80) NOT NULL,
    model_version           VARCHAR(40) NOT NULL,
    detections_json         JSONB NOT NULL DEFAULT '[]'::jsonb,
    primary_damage_class    VARCHAR(40),
    max_confidence          NUMERIC(4,3) CHECK (max_confidence IS NULL OR max_confidence BETWEEN 0 AND 1),
    device_latitude         DOUBLE PRECISION CHECK (device_latitude IS NULL OR device_latitude BETWEEN -90 AND 90),
    device_longitude        DOUBLE PRECISION CHECK (device_longitude IS NULL OR device_longitude BETWEEN -180 AND 180),
    location_source         VARCHAR(40) NOT NULL DEFAULT 'none' CHECK (
                                location_source IN ('none', 'device_gps', 'verified_road_reference')
                            ),
    state_code              VARCHAR(10) REFERENCES indian_states_uts(state_code),
    state_name              VARCHAR(120),
    district_name           VARCHAR(120),
    city_name               VARCHAR(120),
    road_name_input         TEXT,
    captured_at             TIMESTAMPTZ,
    review_status           VARCHAR(32) NOT NULL DEFAULT 'pending_review' CHECK (
                                review_status IN ('pending_review', 'accepted', 'rejected', 'needs_verification')
                            ),
    corrected_damage_class  VARCHAR(40),
    review_notes            TEXT,
    reviewed_by             UUID REFERENCES users(user_id) ON DELETE SET NULL,
    reviewed_at             TIMESTAMPTZ,
    linked_issue_id         UUID REFERENCES road_hazards(issue_id) ON DELETE SET NULL,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ai_detections_review_status
    ON ai_detection_results (review_status);

-- ------------------------------------------------------------------------------
-- 8. Inspection Records (Unmet Road Needs + Decision Support Prioritisation)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS inspection_records (
    inspection_id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    issue_id                UUID NOT NULL REFERENCES road_hazards(issue_id) ON DELETE CASCADE,
    inspector_user_id       UUID REFERENCES users(user_id) ON DELETE SET NULL,
    responsible_authority   TEXT,
    inspection_date         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    inspection_status       VARCHAR(40) NOT NULL CHECK (
                                inspection_status IN (
                                    'Needs Inspection',
                                    'Awaiting Verification',
                                    'Inspection Completed'
                                )
                            ),
    priority_score_snapshot NUMERIC(5,2),
    priority_factors_json   JSONB DEFAULT '{}'::jsonb,
    inspection_notes        TEXT,
    evidence_url            TEXT,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inspection_records_issue
    ON inspection_records (issue_id);

-- ------------------------------------------------------------------------------
-- 9. Repair Records (Explicitly avoids assuming neglect when status unknown)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS repair_records (
    repair_id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    issue_id                UUID NOT NULL REFERENCES road_hazards(issue_id) ON DELETE CASCADE,
    repair_status           VARCHAR(40) NOT NULL CHECK (
                                repair_status IN (
                                    'Repair Status Unknown',
                                    'Repair Scheduled',
                                    'Repair Confirmed'
                                )
                            ),
    responsible_authority   TEXT,
    confirmation_evidence   TEXT,
    evidence_image_url      TEXT,
    repair_notes            TEXT,
    updated_by              UUID REFERENCES users(user_id) ON DELETE SET NULL,
    last_updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_repair_records_issue
    ON repair_records (issue_id);

-- ------------------------------------------------------------------------------
-- 10. Verification History (Immutable Audit Trail)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS verification_history (
    history_id              BIGSERIAL PRIMARY KEY,
    entity_type             VARCHAR(32) NOT NULL CHECK (
                                entity_type IN ('road_hazard', 'ai_detection', 'speed_limit')
                            ),
    entity_id               TEXT NOT NULL,
    previous_status         VARCHAR(64),
    new_status              VARCHAR(64) NOT NULL,
    changed_by              UUID REFERENCES users(user_id) ON DELETE SET NULL,
    change_notes            TEXT,
    changed_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_verification_history_entity
    ON verification_history (entity_type, entity_id);
