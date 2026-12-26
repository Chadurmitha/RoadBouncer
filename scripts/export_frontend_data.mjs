/**
 * RoadBouncer – Compact India-Wide Frontend Seed Exporter
 *
 * Exports a lightweight (< 150 KB) JSON bundle for offline/fallback PWA rendering
 * containing:
 *   - All 36 Indian States & UTs metadata + coverage status
 *   - Official MoRTH 2022-2023 State/UT & 2022-2024 National accident totals
 *   - Multi-state demonstration speed-limit corridors (clearly labelled demo_verified)
 *   - Multi-state demonstration road hazards (clearly labelled synthetic_demo)
 *   - Small sample of genuine OSM named arterial segments (max ~150 across 7 corridors)
 *
 * Never places multi-megabyte raw/processed datasets inside frontend/public/.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

function parseCsv(text) {
  const lines = text.replace(/\r\n/g, "\n").split("\n").filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const parseRow = (line) => {
    const cells = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        cells.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  };
  const headers = parseRow(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = parseRow(line);
    const row = {};
    headers.forEach((h, idx) => {
      row[h] = vals[idx] ?? "";
    });
    return row;
  });
}

const INDIAN_STATES_UTS = [
  { state_code: "IN-AP", state_ut_name: "Andhra Pradesh", jurisdiction_type: "State", region_zone: "Southern", geofabrik_zone: "southern-zone", capital_city: "Amaravati", center_lat: 15.9129, center_lon: 79.7400, road_network_coverage: "not_loaded" },
  { state_code: "IN-AR", state_ut_name: "Arunachal Pradesh", jurisdiction_type: "State", region_zone: "North-Eastern", geofabrik_zone: "north-eastern-zone", capital_city: "Itanagar", center_lat: 28.2180, center_lon: 94.7278, road_network_coverage: "not_loaded" },
  { state_code: "IN-AS", state_ut_name: "Assam", jurisdiction_type: "State", region_zone: "North-Eastern", geofabrik_zone: "north-eastern-zone", capital_city: "Dispur", center_lat: 26.1445, center_lon: 91.7362, road_network_coverage: "corridor_sample" },
  { state_code: "IN-BR", state_ut_name: "Bihar", jurisdiction_type: "State", region_zone: "Eastern", geofabrik_zone: "eastern-zone", capital_city: "Patna", center_lat: 25.5941, center_lon: 85.1376, road_network_coverage: "not_loaded" },
  { state_code: "IN-CG", state_ut_name: "Chhattisgarh", jurisdiction_type: "State", region_zone: "Central", geofabrik_zone: "central-zone", capital_city: "Raipur", center_lat: 21.2514, center_lon: 81.6296, road_network_coverage: "not_loaded" },
  { state_code: "IN-GA", state_ut_name: "Goa", jurisdiction_type: "State", region_zone: "Western", geofabrik_zone: "western-zone", capital_city: "Panaji", center_lat: 15.4909, center_lon: 73.8278, road_network_coverage: "not_loaded" },
  { state_code: "IN-GJ", state_ut_name: "Gujarat", jurisdiction_type: "State", region_zone: "Western", geofabrik_zone: "western-zone", capital_city: "Gandhinagar", center_lat: 23.2156, center_lon: 72.6369, road_network_coverage: "not_loaded" },
  { state_code: "IN-HR", state_ut_name: "Haryana", jurisdiction_type: "State", region_zone: "Northern", geofabrik_zone: "northern-zone", capital_city: "Chandigarh", center_lat: 29.0588, center_lon: 76.0856, road_network_coverage: "not_loaded" },
  { state_code: "IN-HP", state_ut_name: "Himachal Pradesh", jurisdiction_type: "State", region_zone: "Northern", geofabrik_zone: "northern-zone", capital_city: "Shimla", center_lat: 31.1048, center_lon: 77.1734, road_network_coverage: "not_loaded" },
  { state_code: "IN-JH", state_ut_name: "Jharkhand", jurisdiction_type: "State", region_zone: "Eastern", geofabrik_zone: "eastern-zone", capital_city: "Ranchi", center_lat: 23.3441, center_lon: 85.3096, road_network_coverage: "not_loaded" },
  { state_code: "IN-KA", state_ut_name: "Karnataka", jurisdiction_type: "State", region_zone: "Southern", geofabrik_zone: "southern-zone", capital_city: "Bengaluru", center_lat: 12.9352, center_lon: 77.6245, road_network_coverage: "corridor_sample" },
  { state_code: "IN-KL", state_ut_name: "Kerala", jurisdiction_type: "State", region_zone: "Southern", geofabrik_zone: "southern-zone", capital_city: "Thiruvananthapuram", center_lat: 10.8505, center_lon: 76.2711, road_network_coverage: "not_loaded" },
  { state_code: "IN-MP", state_ut_name: "Madhya Pradesh", jurisdiction_type: "State", region_zone: "Central", geofabrik_zone: "central-zone", capital_city: "Bhopal", center_lat: 23.2299, center_lon: 77.4126, road_network_coverage: "corridor_sample" },
  { state_code: "IN-MH", state_ut_name: "Maharashtra", jurisdiction_type: "State", region_zone: "Western", geofabrik_zone: "western-zone", capital_city: "Mumbai", center_lat: 19.0760, center_lon: 72.8777, road_network_coverage: "corridor_sample" },
  { state_code: "IN-MN", state_ut_name: "Manipur", jurisdiction_type: "State", region_zone: "North-Eastern", geofabrik_zone: "north-eastern-zone", capital_city: "Imphal", center_lat: 24.8170, center_lon: 93.9368, road_network_coverage: "not_loaded" },
  { state_code: "IN-ML", state_ut_name: "Meghalaya", jurisdiction_type: "State", region_zone: "North-Eastern", geofabrik_zone: "north-eastern-zone", capital_city: "Shillong", center_lat: 25.5788, center_lon: 91.8933, road_network_coverage: "not_loaded" },
  { state_code: "IN-MZ", state_ut_name: "Mizoram", jurisdiction_type: "State", region_zone: "North-Eastern", geofabrik_zone: "north-eastern-zone", capital_city: "Aizawl", center_lat: 23.7271, center_lon: 92.7176, road_network_coverage: "not_loaded" },
  { state_code: "IN-NL", state_ut_name: "Nagaland", jurisdiction_type: "State", region_zone: "North-Eastern", geofabrik_zone: "north-eastern-zone", capital_city: "Kohima", center_lat: 25.6751, center_lon: 94.1086, road_network_coverage: "not_loaded" },
  { state_code: "IN-OD", state_ut_name: "Odisha", jurisdiction_type: "State", region_zone: "Eastern", geofabrik_zone: "eastern-zone", capital_city: "Bhubaneswar", center_lat: 20.2961, center_lon: 85.8245, road_network_coverage: "not_loaded" },
  { state_code: "IN-PB", state_ut_name: "Punjab", jurisdiction_type: "State", region_zone: "Northern", geofabrik_zone: "northern-zone", capital_city: "Chandigarh", center_lat: 31.1471, center_lon: 75.3412, road_network_coverage: "not_loaded" },
  { state_code: "IN-RJ", state_ut_name: "Rajasthan", jurisdiction_type: "State", region_zone: "Northern", geofabrik_zone: "northern-zone", capital_city: "Jaipur", center_lat: 26.9124, center_lon: 75.7873, road_network_coverage: "not_loaded" },
  { state_code: "IN-SK", state_ut_name: "Sikkim", jurisdiction_type: "State", region_zone: "North-Eastern", geofabrik_zone: "north-eastern-zone", capital_city: "Gangtok", center_lat: 27.3314, center_lon: 88.6138, road_network_coverage: "not_loaded" },
  { state_code: "IN-TN", state_ut_name: "Tamil Nadu", jurisdiction_type: "State", region_zone: "Southern", geofabrik_zone: "southern-zone", capital_city: "Chennai", center_lat: 10.9638, center_lon: 76.9544, road_network_coverage: "corridor_sample" },
  { state_code: "IN-TS", state_ut_name: "Telangana", jurisdiction_type: "State", region_zone: "Southern", geofabrik_zone: "southern-zone", capital_city: "Hyderabad", center_lat: 17.3850, center_lon: 78.4867, road_network_coverage: "not_loaded" },
  { state_code: "IN-TR", state_ut_name: "Tripura", jurisdiction_type: "State", region_zone: "North-Eastern", geofabrik_zone: "north-eastern-zone", capital_city: "Agartala", center_lat: 23.8315, center_lon: 91.2868, road_network_coverage: "not_loaded" },
  { state_code: "IN-UP", state_ut_name: "Uttar Pradesh", jurisdiction_type: "State", region_zone: "Northern", geofabrik_zone: "northern-zone", capital_city: "Lucknow", center_lat: 26.8467, center_lon: 80.9462, road_network_coverage: "not_loaded" },
  { state_code: "IN-UK", state_ut_name: "Uttarakhand", jurisdiction_type: "State", region_zone: "Northern", geofabrik_zone: "northern-zone", capital_city: "Dehradun", center_lat: 30.3165, center_lon: 78.0322, road_network_coverage: "not_loaded" },
  { state_code: "IN-WB", state_ut_name: "West Bengal", jurisdiction_type: "State", region_zone: "Eastern", geofabrik_zone: "eastern-zone", capital_city: "Kolkata", center_lat: 22.5411, center_lon: 88.3939, road_network_coverage: "corridor_sample" },
  { state_code: "IN-AN", state_ut_name: "Andaman & Nicobar Islands", jurisdiction_type: "Union Territory", region_zone: "Southern", geofabrik_zone: "southern-zone", capital_city: "Sri Vijaya Puram", center_lat: 11.6234, center_lon: 92.7265, road_network_coverage: "not_loaded" },
  { state_code: "IN-CH", state_ut_name: "Chandigarh", jurisdiction_type: "Union Territory", region_zone: "Northern", geofabrik_zone: "northern-zone", capital_city: "Chandigarh", center_lat: 30.7333, center_lon: 76.7794, road_network_coverage: "not_loaded" },
  { state_code: "IN-DH", state_ut_name: "Dadra & Nagar Haveli and Daman & Diu", jurisdiction_type: "Union Territory", region_zone: "Western", geofabrik_zone: "western-zone", capital_city: "Daman", center_lat: 20.3974, center_lon: 72.8328, road_network_coverage: "not_loaded" },
  { state_code: "IN-DL", state_ut_name: "Delhi", jurisdiction_type: "Union Territory", region_zone: "Northern", geofabrik_zone: "northern-zone", capital_city: "New Delhi", center_lat: 28.5800, center_lon: 77.2000, road_network_coverage: "corridor_sample" },
  { state_code: "IN-JK", state_ut_name: "Jammu & Kashmir", jurisdiction_type: "Union Territory", region_zone: "Northern", geofabrik_zone: "northern-zone", capital_city: "Srinagar", center_lat: 34.0837, center_lon: 74.7973, road_network_coverage: "not_loaded" },
  { state_code: "IN-LA", state_ut_name: "Ladakh", jurisdiction_type: "Union Territory", region_zone: "Northern", geofabrik_zone: "northern-zone", capital_city: "Leh", center_lat: 34.1526, center_lon: 77.5771, road_network_coverage: "not_loaded" },
  { state_code: "IN-LD", state_ut_name: "Lakshadweep", jurisdiction_type: "Union Territory", region_zone: "Southern", geofabrik_zone: "southern-zone", capital_city: "Kavaratti", center_lat: 10.5667, center_lon: 72.6417, road_network_coverage: "not_loaded" },
  { state_code: "IN-PY", state_ut_name: "Puducherry", jurisdiction_type: "Union Territory", region_zone: "Southern", geofabrik_zone: "southern-zone", capital_city: "Puducherry", center_lat: 11.9416, center_lon: 79.8083, road_network_coverage: "not_loaded" },
];

function main() {
  const natAcc = parseCsv(
    fs.readFileSync(path.join(ROOT, "data/processed/accident_data/morth_national_totals_clean.csv"), "utf8")
  );
  const stateAcc = parseCsv(
    fs.readFileSync(path.join(ROOT, "data/processed/accident_data/morth_statewise_accidents_clean.csv"), "utf8")
  );
  const hazards = parseCsv(
    fs.readFileSync(path.join(ROOT, "data/processed/road_hazards/road_hazards_clean.csv"), "utf8")
  );
  const speedLimits = parseCsv(
    fs.readFileSync(path.join(ROOT, "data/raw/speed_limits/verified_speed_limits_demo.csv"), "utf8")
  );
  const osmSpeeds = parseCsv(
    fs.readFileSync(path.join(ROOT, "data/processed/road_network/osm_explicit_maxspeed_tags.csv"), "utf8")
  ).slice(0, 120);

  const bundle = {
    generated_at: new Date().toISOString(),
    provenance_notice:
      "Combines official MoRTH accident statistics (36 States/UTs), genuine OSM explicit maxspeed samples, and explicitly labelled synthetic demonstration hazards & speed corridors.",
    states_uts: INDIAN_STATES_UTS,
    national_accidents: natAcc.map((r) => ({
      ...r,
      data_year: Number(r.data_year),
      total_accidents: Number(r.total_accidents),
      persons_killed: Number(r.persons_killed),
      persons_injured: Number(r.persons_injured),
    })),
    state_accidents: stateAcc.map((r) => ({
      ...r,
      data_year: Number(r.data_year),
      total_accidents: Number(r.total_accidents),
      persons_killed: Number(r.persons_killed),
    })),
    hazards: hazards.map((h) => ({
      ...h,
      latitude: Number(h.latitude),
      longitude: Number(h.longitude),
      independent_report_count: Number(h.independent_report_count),
    })),
    speed_limits: speedLimits.map((s, idx) => ({
      speed_limit_id: idx + 1,
      ...s,
      applicable_speed_limit: Number(s.applicable_speed_limit),
      start_lat: Number(s.start_lat),
      start_lon: Number(s.start_lon),
      end_lat: Number(s.end_lat),
      end_lon: Number(s.end_lon),
    })),
    osm_maxspeed_sample_count: osmSpeeds.length,
    osm_maxspeed_samples: osmSpeeds,
  };

  const outDir = path.join(ROOT, "frontend", "public", "data");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "roadbouncer_india_seed.json");
  fs.writeFileSync(outPath, JSON.stringify(bundle, null, 2), "utf8");
  const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`Exported compact frontend seed to ${outPath} (${sizeKb} KB)`);
}

main();
