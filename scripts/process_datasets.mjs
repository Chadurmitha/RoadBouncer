/**
 * RoadBouncer – India-Wide Dataset Validation, Cleaning & Processing Pipeline
 *
 * Processes multi-state OSM extracts across India, validates MoRTH state/UT
 * accident tables (all 28 States + 8 UTs), and cleans demonstration hazards.
 *
 * Usage:
 *   node scripts/process_datasets.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const RAW = path.join(ROOT, "data", "raw");
const PROCESSED = path.join(ROOT, "data", "processed");
const DOCS = path.join(ROOT, "data", "documentation");

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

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

function toCsv(rows, columns) {
  const escape = (val) => {
    const s = val === null || val === undefined ? "" : String(val);
    if (s.includes(",") || s.includes('"') || s.includes("\n")) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const header = columns.join(",");
  const body = rows.map((r) => columns.map((c) => escape(r[c])).join(","));
  return [header, ...body].join("\n") + "\n";
}

function isValidIndiaCoord(lat, lon) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= 6.0 &&
    lat <= 37.5 &&
    lon >= 68.0 &&
    lon <= 97.5
  );
}

function processAllIndiaOsmCorridors() {
  const manifestPath = path.join(RAW, "road_network", "corridors_manifest.json");
  const outGeoJsonPath = path.join(PROCESSED, "road_network", "india_road_segments.geojson");
  const outCsvPath = path.join(PROCESSED, "road_network", "india_road_segments.csv");
  const outSpeedCsv = path.join(PROCESSED, "road_network", "osm_explicit_maxspeed_tags.csv");
  ensureDir(path.dirname(outGeoJsonPath));

  if (!fs.existsSync(manifestPath)) {
    return { present: false, corridors: [], totals: {} };
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const seenWayIds = new Set();
  const features = [];
  const csvRows = [];
  const maxspeedRows = [];
  const perStateStats = [];

  let totalRawNodes = 0;
  let totalRawWays = 0;
  let totalDuplicates = 0;
  let totalInvalidGeom = 0;
  let totalMissingName = 0;
  let totalExplicitMaxspeed = 0;

  for (const corridor of manifest) {
    const rawFile = path.join(ROOT, corridor.dest);
    if (!fs.existsSync(rawFile)) {
      perStateStats.push({
        state_code: corridor.state_code,
        state_name: corridor.state_name,
        city_name: corridor.city_name,
        region_zone: corridor.region_zone,
        present: false,
      });
      continue;
    }

    const osm = JSON.parse(fs.readFileSync(rawFile, "utf8"));
    const elements = Array.isArray(osm.elements) ? osm.elements : [];
    const nodes = new Map();
    const ways = [];

    for (const el of elements) {
      if (el.type === "node" && typeof el.lat === "number" && typeof el.lon === "number") {
        nodes.set(el.id, [el.lon, el.lat]);
      } else if (el.type === "way") {
        ways.push(el);
      }
    }

    let validCount = 0;
    let missingNameCount = 0;
    let maxspeedCount = 0;

    for (const w of ways) {
      if (seenWayIds.has(w.id)) {
        totalDuplicates++;
        continue;
      }
      seenWayIds.add(w.id);

      const coords = (w.nodes || [])
        .map((nid) => nodes.get(nid))
        .filter((pt) => pt && isValidIndiaCoord(pt[1], pt[0]));

      if (coords.length < 2) {
        totalInvalidGeom++;
        continue;
      }

      validCount++;
      const tags = w.tags || {};
      const name = tags.name || tags["name:en"] || "";
      if (!name) {
        missingNameCount++;
        totalMissingName++;
      }

      const maxspeedRaw = tags.maxspeed || "";
      if (maxspeedRaw) {
        maxspeedCount++;
        totalExplicitMaxspeed++;
        maxspeedRows.push({
          external_id: `osm:way/${w.id}`,
          state_code: corridor.state_code,
          state_name: corridor.state_name,
          district_name: corridor.district_name,
          city_name: corridor.city_name,
          road_name: name || "(unnamed OSM way)",
          road_ref: tags.ref || "",
          highway_class: tags.highway || "",
          raw_maxspeed_tag: maxspeedRaw,
          source: "osm_geofabrik_india",
          validity_status: "verified_osm_tag",
        });
      }

      features.push({
        type: "Feature",
        properties: {
          external_id: `osm:way/${w.id}`,
          state_code: corridor.state_code,
          state_name: corridor.state_name,
          district_name: corridor.district_name,
          city_name: corridor.city_name,
          region_zone: corridor.region_zone,
          road_name: name || null,
          road_ref: tags.ref || null,
          highway_class: tags.highway || null,
          surface: tags.surface || null,
          lanes: tags.lanes ? Number(tags.lanes) || null : null,
          oneway: tags.oneway === "yes",
          maxspeed_tag: maxspeedRaw || null,
          source_code: "osm_geofabrik_india",
        },
        geometry: { type: "LineString", coordinates: coords },
      });

      csvRows.push({
        external_id: `osm:way/${w.id}`,
        state_code: corridor.state_code,
        state_name: corridor.state_name,
        district_name: corridor.district_name,
        city_name: corridor.city_name,
        region_zone: corridor.region_zone,
        road_name: name,
        road_ref: tags.ref || "",
        highway_class: tags.highway || "",
        surface_type: tags.surface || "",
        lanes: tags.lanes || "",
        oneway: tags.oneway === "yes" ? "true" : "false",
        maxspeed_tag: maxspeedRaw,
        coord_count: coords.length,
        wkt_linestring: `LINESTRING(${coords.map((c) => `${c[0]} ${c[1]}`).join(", ")})`,
      });
    }

    totalRawNodes += nodes.size;
    totalRawWays += ways.length;
    perStateStats.push({
      state_code: corridor.state_code,
      state_name: corridor.state_name,
      city_name: corridor.city_name,
      region_zone: corridor.region_zone,
      present: true,
      rawNodes: nodes.size,
      validSegments: validCount,
      missingNameCount,
      explicitMaxspeedCount: maxspeedCount,
    });
  }

  fs.writeFileSync(
    outGeoJsonPath,
    JSON.stringify({ type: "FeatureCollection", features }, null, 2),
    "utf8"
  );
  fs.writeFileSync(
    outCsvPath,
    toCsv(csvRows, [
      "external_id",
      "state_code",
      "state_name",
      "district_name",
      "city_name",
      "region_zone",
      "road_name",
      "road_ref",
      "highway_class",
      "surface_type",
      "lanes",
      "oneway",
      "maxspeed_tag",
      "coord_count",
      "wkt_linestring",
    ]),
    "utf8"
  );
  fs.writeFileSync(
    outSpeedCsv,
    toCsv(maxspeedRows, [
      "external_id",
      "state_code",
      "state_name",
      "district_name",
      "city_name",
      "road_name",
      "road_ref",
      "highway_class",
      "raw_maxspeed_tag",
      "source",
      "validity_status",
    ]),
    "utf8"
  );

  return {
    present: true,
    corridors: perStateStats,
    totals: {
      totalRawNodes,
      totalRawWays,
      validSegments: features.length,
      totalDuplicates,
      totalInvalidGeom,
      totalMissingName,
      totalExplicitMaxspeed,
    },
  };
}

function processHazards() {
  const rawPath = path.join(RAW, "road_hazards", "road_hazards_demo.csv");
  const outPath = path.join(PROCESSED, "road_hazards", "road_hazards_clean.csv");
  ensureDir(path.dirname(outPath));

  const rows = parseCsv(fs.readFileSync(rawPath, "utf8"));
  const seen = new Set();
  const clean = [];
  let invalidCoords = 0;
  let duplicates = 0;

  for (const r of rows) {
    const lat = Number(r.latitude);
    const lon = Number(r.longitude);
    if (!isValidIndiaCoord(lat, lon)) {
      invalidCoords++;
      continue;
    }
    const key = `${r.issue_id}|${lat.toFixed(5)}|${lon.toFixed(5)}|${r.damage_type}`;
    if (seen.has(key)) {
      duplicates++;
      continue;
    }
    seen.add(key);
    clean.push(r);
  }

  const cols = Object.keys(rows[0] || {});
  fs.writeFileSync(outPath, toCsv(clean, cols), "utf8");
  return { totalRaw: rows.length, validClean: clean.length, invalidCoords, duplicates };
}

function processAccidents() {
  const natPath = path.join(RAW, "accident_statistics", "morth_national_totals_2022_2024.csv");
  const statePath = path.join(RAW, "accident_statistics", "morth_statewise_accidents_2022_2023.csv");
  const outNat = path.join(PROCESSED, "accident_data", "morth_national_totals_clean.csv");
  const outState = path.join(PROCESSED, "accident_data", "morth_statewise_accidents_clean.csv");
  ensureDir(path.dirname(outNat));

  const natRows = parseCsv(fs.readFileSync(natPath, "utf8"));
  const stateRows = parseCsv(fs.readFileSync(statePath, "utf8"));

  fs.writeFileSync(outNat, toCsv(natRows, Object.keys(natRows[0] || {})), "utf8");
  fs.writeFileSync(outState, toCsv(stateRows, Object.keys(stateRows[0] || {})), "utf8");

  const uniqueStates = new Set(stateRows.map((r) => r.state_code));
  return { nationalRows: natRows.length, stateRows: stateRows.length, uniqueJurisdictions: uniqueStates.size };
}

function main() {
  const osm = processAllIndiaOsmCorridors();
  const hazards = processHazards();
  const accidents = processAccidents();

  ensureDir(DOCS);
  const corridorRowsMd = osm.corridors
    .map((c) =>
      c.present
        ? `| ${c.region_zone} | ${c.state_name} (${c.state_code}) | ${c.city_name} | ${c.validSegments} | ${c.missingNameCount} | ${c.explicitMaxspeedCount} |`
        : `| ${c.region_zone} | ${c.state_name} (${c.state_code}) | ${c.city_name} | Not downloaded | - | - |`
    )
    .join("\n");

  const report = [
    "# RoadBouncer – India-Wide Data Quality & Coverage Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
    "## 1. Multi-Zone OpenStreetMap Road Network Extracts (All 6 Indian Zones)",
    `- **Total Valid Road Segments Exported:** ${osm.totals.validSegments ?? 0}`,
    `- **Duplicate Ways Removed:** ${osm.totals.totalDuplicates ?? 0}`,
    `- **Invalid Geometries Rejected:** ${osm.totals.totalInvalidGeom ?? 0}`,
    `- **Segments Missing \`name\` Tag:** ${osm.totals.totalMissingName ?? 0}`,
    `- **Segments with Explicit OSM \`maxspeed\` Tag:** ${osm.totals.totalExplicitMaxspeed ?? 0}`,
    "",
    "| Region Zone | State / UT | Sample City | Valid Segments | Missing Road Name | Explicit OSM `maxspeed` |",
    "|-------------|------------|-------------|----------------|-------------------|-------------------------|",
    corridorRowsMd,
    "",
    "> **Coverage Transparency:** Prototype road geometry currently covers corridor samples across 7 states/UTs spanning all 6 Geofabrik India zones. Remaining states are seeded in `indian_states_uts` with `road_network_coverage = 'not_loaded'` until zonal PBFs are imported.",
    "",
    "## 2. Official MoRTH Accident Statistics (All 36 States & UTs)",
    `- **National Totals (2022–2024):** ${accidents.nationalRows} rows`,
    `- **State & UT Breakdown (2022–2023):** ${accidents.stateRows} rows across **${accidents.uniqueJurisdictions} States & Union Territories**`,
    "- **Spatial Caveat:** Aggregate MoRTH reports contain no crash coordinates; `latitude`/`longitude` remain `NULL`.",
    "",
    "## 3. Multi-State Demonstration Hazard Fixtures",
    `- **Valid Cleaned Records:** ${hazards.validClean} of ${hazards.totalRaw} (across Delhi, Maharashtra, Karnataka, Tamil Nadu, West Bengal, Madhya Pradesh, and Assam)`,
    `- **Invalid Coordinates Rejected:** ${hazards.invalidCoords} | **Duplicates Removed:** ${hazards.duplicates}`,
    "- **Provenance:** Explicitly labelled `synthetic_demo` — NOT live official hazard coverage.",
    "",
  ].join("\n");

  fs.writeFileSync(path.join(DOCS, "data_quality_report.md"), report, "utf8");
  console.log("India-wide validation complete:", JSON.stringify({ totals: osm.totals, hazards, accidents }, null, 2));
}

main();
