-- ==============================================================================
-- RoadBouncer – Seed All 36 Indian States/UTs, Roles & Data Sources
-- File: 002_seed_roles_and_sources.sql
-- ==============================================================================

INSERT INTO indian_states_uts (
    state_code, state_ut_name, jurisdiction_type, region_zone,
    geofabrik_zone, capital_city, center_lat, center_lon,
    road_network_coverage, accident_stats_coverage, coverage_notes
) VALUES
    -- National aggregate reference
    ('IN-ALL', 'All India', 'National', 'All India', 'india', 'New Delhi', 22.5937, 78.9629, 'corridor_sample', 'official_annual', 'Multi-zone OSM corridor samples across all 6 Geofabrik India zones + national MoRTH aggregates.'),
    -- 28 States
    ('IN-AP', 'Andhra Pradesh', 'State', 'Southern', 'southern-zone', 'Amaravati', 15.9129, 79.7400, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via southern-zone.'),
    ('IN-AR', 'Arunachal Pradesh', 'State', 'North-Eastern', 'north-eastern-zone', 'Itanagar', 28.2180, 94.7278, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via north-eastern-zone.'),
    ('IN-AS', 'Assam', 'State', 'North-Eastern', 'north-eastern-zone', 'Dispur', 26.2006, 92.9376, 'corridor_sample', 'official_annual', 'Guwahati corridor OSM sample + MoRTH 2022-2023 official stats loaded.'),
    ('IN-BR', 'Bihar', 'State', 'Eastern', 'eastern-zone', 'Patna', 25.0961, 85.3131, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via eastern-zone.'),
    ('IN-CG', 'Chhattisgarh', 'State', 'Central', 'central-zone', 'Raipur', 21.2787, 81.8661, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via central-zone.'),
    ('IN-GA', 'Goa', 'State', 'Western', 'western-zone', 'Panaji', 15.2993, 74.1240, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via western-zone.'),
    ('IN-GJ', 'Gujarat', 'State', 'Western', 'western-zone', 'Gandhinagar', 22.2587, 71.1924, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via western-zone.'),
    ('IN-HR', 'Haryana', 'State', 'Northern', 'northern-zone', 'Chandigarh', 29.0588, 76.0856, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via northern-zone.'),
    ('IN-HP', 'Himachal Pradesh', 'State', 'Northern', 'northern-zone', 'Shimla', 31.1048, 77.1734, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via northern-zone.'),
    ('IN-JH', 'Jharkhand', 'State', 'Eastern', 'eastern-zone', 'Ranchi', 23.6102, 85.2799, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via eastern-zone.'),
    ('IN-KA', 'Karnataka', 'State', 'Southern', 'southern-zone', 'Bengaluru', 15.3173, 75.7139, 'corridor_sample', 'official_annual', 'Bengaluru corridor OSM sample + MoRTH 2022-2023 official stats loaded.'),
    ('IN-KL', 'Kerala', 'State', 'Southern', 'southern-zone', 'Thiruvananthapuram', 10.8505, 76.2711, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via southern-zone.'),
    ('IN-MP', 'Madhya Pradesh', 'State', 'Central', 'central-zone', 'Bhopal', 22.9734, 78.6569, 'corridor_sample', 'official_annual', 'Bhopal corridor OSM sample + MoRTH 2022-2023 official stats loaded.'),
    ('IN-MH', 'Maharashtra', 'State', 'Western', 'western-zone', 'Mumbai', 19.7515, 75.7139, 'corridor_sample', 'official_annual', 'Mumbai corridor OSM sample + MoRTH 2022-2023 official stats loaded.'),
    ('IN-MN', 'Manipur', 'State', 'North-Eastern', 'north-eastern-zone', 'Imphal', 24.6637, 93.9063, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via north-eastern-zone.'),
    ('IN-ML', 'Meghalaya', 'State', 'North-Eastern', 'north-eastern-zone', 'Shillong', 25.4670, 91.3662, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via north-eastern-zone.'),
    ('IN-MZ', 'Mizoram', 'State', 'North-Eastern', 'north-eastern-zone', 'Aizawl', 23.1645, 92.9376, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via north-eastern-zone.'),
    ('IN-NL', 'Nagaland', 'State', 'North-Eastern', 'north-eastern-zone', 'Kohima', 26.1584, 94.5624, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via north-eastern-zone.'),
    ('IN-OD', 'Odisha', 'State', 'Eastern', 'eastern-zone', 'Bhubaneswar', 20.9517, 85.0985, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via eastern-zone.'),
    ('IN-PB', 'Punjab', 'State', 'Northern', 'northern-zone', 'Chandigarh', 31.1471, 75.3412, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via northern-zone.'),
    ('IN-RJ', 'Rajasthan', 'State', 'Northern', 'northern-zone', 'Jaipur', 27.0238, 74.2179, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via northern-zone.'),
    ('IN-SK', 'Sikkim', 'State', 'North-Eastern', 'north-eastern-zone', 'Gangtok', 27.5330, 88.5122, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via north-eastern-zone.'),
    ('IN-TN', 'Tamil Nadu', 'State', 'Southern', 'southern-zone', 'Chennai', 11.1271, 78.6569, 'corridor_sample', 'official_annual', 'Coimbatore corridor OSM sample + MoRTH 2022-2023 official stats loaded.'),
    ('IN-TS', 'Telangana', 'State', 'Southern', 'southern-zone', 'Hyderabad', 18.1124, 79.0193, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via southern-zone.'),
    ('IN-TR', 'Tripura', 'State', 'North-Eastern', 'north-eastern-zone', 'Agartala', 23.9408, 91.9882, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via north-eastern-zone.'),
    ('IN-UP', 'Uttar Pradesh', 'State', 'Northern', 'northern-zone', 'Lucknow', 26.8467, 80.9462, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via northern-zone.'),
    ('IN-UK', 'Uttarakhand', 'State', 'Northern', 'northern-zone', 'Dehradun', 30.0668, 79.0193, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via northern-zone.'),
    ('IN-WB', 'West Bengal', 'State', 'Eastern', 'eastern-zone', 'Kolkata', 22.9868, 87.8550, 'corridor_sample', 'official_annual', 'Kolkata corridor OSM sample + MoRTH 2022-2023 official stats loaded.'),
    -- 8 Union Territories
    ('IN-AN', 'Andaman & Nicobar Islands', 'Union Territory', 'Southern', 'southern-zone', 'Sri Vijaya Puram', 11.7401, 92.6586, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via southern-zone.'),
    ('IN-CH', 'Chandigarh', 'Union Territory', 'Northern', 'northern-zone', 'Chandigarh', 30.7333, 76.7794, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via northern-zone.'),
    ('IN-DH', 'Dadra & Nagar Haveli and Daman & Diu', 'Union Territory', 'Western', 'western-zone', 'Daman', 20.3974, 72.8328, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via western-zone.'),
    ('IN-DL', 'Delhi', 'Union Territory', 'Northern', 'northern-zone', 'New Delhi', 28.6139, 77.2090, 'corridor_sample', 'official_annual', 'New Delhi corridor OSM sample + MoRTH 2022-2023 official stats loaded.'),
    ('IN-JK', 'Jammu & Kashmir', 'Union Territory', 'Northern', 'northern-zone', 'Srinagar', 33.7782, 76.5762, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via northern-zone.'),
    ('IN-LA', 'Ladakh', 'Union Territory', 'Northern', 'northern-zone', 'Leh', 34.1526, 77.5771, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via northern-zone.'),
    ('IN-LD', 'Lakshadweep', 'Union Territory', 'Southern', 'southern-zone', 'Kavaratti', 10.5667, 72.6417, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded (0 reported in 2022-2023).'),
    ('IN-PY', 'Puducherry', 'Union Territory', 'Southern', 'southern-zone', 'Puducherry', 11.9416, 79.8083, 'not_loaded', 'official_annual', 'MoRTH 2022-2023 official stats loaded; OSM extract available via southern-zone.')
ON CONFLICT (state_code) DO UPDATE SET
    state_ut_name = EXCLUDED.state_ut_name,
    region_zone = EXCLUDED.region_zone,
    geofabrik_zone = EXCLUDED.geofabrik_zone,
    center_lat = EXCLUDED.center_lat,
    center_lon = EXCLUDED.center_lon,
    road_network_coverage = EXCLUDED.road_network_coverage,
    coverage_notes = EXCLUDED.coverage_notes;

INSERT INTO roles (role_name, description) VALUES
    ('driver', 'End-user driver consuming verified speed limits, hazard warnings, and community reporting across India.'),
    ('inspector', 'Field reviewer / engineer reviewing AI detections, validating locations, and logging inspections.'),
    ('authority', 'Road authority representative updating repair confirmations and reviewing priority queues.'),
    ('admin', 'System administrator managing datasets, users, and verification audit trails.')
ON CONFLICT (role_name) DO NOTHING;

INSERT INTO data_sources (
    source_code, source_name, source_category, source_url,
    licence, attribution_text, publication_year,
    coverage_notes, limitations_notes, is_official
) VALUES
(
    'osm_geofabrik_india',
    'OpenStreetMap / Geofabrik India (All 6 Regional Zones + Corridor Samples)',
    'road_network',
    'https://download.geofabrik.de/asia/india.html',
    'ODbL 1.0 (Open Database License)',
    'Map data © OpenStreetMap contributors, available under the Open Database License (ODbL).',
    2026,
    'Covers all 6 Geofabrik India zones (Northern, Southern, Eastern, Western, Central, North-Eastern); prototype includes corridor samples across 7 states/UTs.',
    'Crowd-mapped attributes such as maxspeed, lanes, and surface are incomplete across India and not legally authoritative.',
    FALSE
),
(
    'pmgsy_geosadak',
    'PMGSY GeoSadak Open Data (Ministry of Rural Development)',
    'rural_roads',
    'https://geosadak-pmgsy.nic.in/OpenData',
    'Government Open Data License - India (GODL)',
    'Ministry of Rural Development, Government of India. PMGSY Rural Connectivity Datasets (PRCD), https://geosadak-pmgsy.nic.in/OpenData, under GODL.',
    2022,
    'All-India state-wise rural road shapefiles (DRRP, Candidate Roads, Habitations, PMGSY Proposals I-IV).',
    'Portal uses interactive state/layer selection; does not provide live pavement condition or real-time hazard feeds.',
    TRUE
),
(
    'rdd2022_india',
    'RDD2022 – Crowdsensing-based Road Damage Dataset (India Subset)',
    'ai_dataset',
    'https://github.com/sekilab/RoadDamageDetector',
    'CC BY-SA 4.0',
    'Arya et al., RDD2022 / sekilab/RoadDamageDetector (CC BY-SA 4.0).',
    2022,
    'Multi-country road damage dataset including India images (smartphone-mounted vehicles) for AI training/validation.',
    'Training images only; must NOT be treated as live GPS-tagged public road hazard reports.',
    FALSE
),
(
    'iit_madras_pothole',
    'IIT Madras Pothole Detection Dataset (Roboflow Universe)',
    'ai_dataset',
    'https://universe.roboflow.com/indian-institute-of-technology-madras-xamot/pothole-detection-huf2x',
    'Public Domain / Roboflow Universe Terms (verify exact version page)',
    'Indian Institute of Technology Madras Pothole Detection dataset on Roboflow Universe.',
    2023,
    'Annotated pothole and crack imagery (pothole, crocodile crack, longitudinal crack) for AI model training/testing.',
    'Requires Roboflow API key or manual download; training imagery is not live road-condition reporting.',
    FALSE
),
(
    'morth_road_accidents',
    'MoRTH Road Accidents in India (Transport Research Wing) & data.gov.in',
    'accident_stats',
    'https://morth.nic.in/',
    'Government Open Data License - India (GODL)',
    'Ministry of Road Transport and Highways (MoRTH), Transport Research Wing, Government of India.',
    2024,
    'Published annual national and state/UT-wise aggregate road accident and fatality statistics across all 28 States and 8 UTs (2022-2024).',
    'Aggregate statistical tables only; exact accident lat/lon coordinates are not publicly released in these reports and must never be fabricated.',
    TRUE
),
(
    'roadbouncer_demo_verified',
    'RoadBouncer Multi-State Demonstration Records',
    'synthetic_demo',
    NULL,
    'Project Internal / MIT (Code & Demo Fixtures)',
    'RoadBouncer Team infinityLoop – Curated multi-state demonstration records for prototype testing only.',
    2026,
    'Illustrative sample corridors and hazard fixtures across Delhi, Maharashtra, Karnataka, Tamil Nadu, West Bengal, Madhya Pradesh, and Assam.',
    'SYNTHETIC / DEMONSTRATION DATA ONLY. Not official live hazard coverage or legally posted speed limits across all roads.',
    FALSE
)
ON CONFLICT (source_code) DO UPDATE SET
    source_name = EXCLUDED.source_name,
    licence = EXCLUDED.licence,
    attribution_text = EXCLUDED.attribution_text,
    coverage_notes = EXCLUDED.coverage_notes,
    limitations_notes = EXCLUDED.limitations_notes;
