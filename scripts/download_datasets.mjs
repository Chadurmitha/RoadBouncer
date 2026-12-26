/**
 * RoadBouncer – India-Wide Dataset Download & Availability Probe Script
 *
 * Covers all 6 Geofabrik India zones, India extent GeoJSON, multi-state OSM
 * corridor extracts across all 6 zones, RDD2022 documentation, and MoRTH/OGD probes.
 *
 * Usage:
 *   node scripts/download_datasets.mjs
 *   node scripts/download_datasets.mjs --zone=northern-zone
 *   node scripts/download_datasets.mjs --india-pbf
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const RAW_DIR = path.join(ROOT, "data", "raw");
const DOCS_DIR = path.join(ROOT, "data", "documentation");

const GEOFABRIK_ZONES = [
  "northern-zone",
  "southern-zone",
  "eastern-zone",
  "western-zone",
  "central-zone",
  "north-eastern-zone",
];

// Manageable regional OSM Overpass test corridors spanning ALL 6 Indian zones
const INDIA_CORRIDORS = [
  {
    id: "in_dl_new_delhi",
    state_code: "IN-DL",
    state_name: "Delhi",
    district_name: "New Delhi",
    city_name: "New Delhi",
    region_zone: "Northern",
    bbox: [28.54, 77.16, 28.62, 77.24],
    dest: "data/raw/road_network/osm_in_dl_new_delhi.json",
  },
  {
    id: "in_mh_mumbai",
    state_code: "IN-MH",
    state_name: "Maharashtra",
    district_name: "Mumbai Suburban",
    city_name: "Mumbai",
    region_zone: "Western",
    bbox: [19.05, 72.82, 19.12, 72.88],
    dest: "data/raw/road_network/osm_in_mh_mumbai.json",
  },
  {
    id: "in_ka_bengaluru",
    state_code: "IN-KA",
    state_name: "Karnataka",
    district_name: "Bengaluru Urban",
    city_name: "Bengaluru",
    region_zone: "Southern",
    bbox: [12.91, 77.59, 12.97, 77.66],
    dest: "data/raw/road_network/osm_in_ka_bengaluru.json",
  },
  {
    id: "in_tn_coimbatore",
    state_code: "IN-TN",
    state_name: "Tamil Nadu",
    district_name: "Coimbatore",
    city_name: "Coimbatore",
    region_zone: "Southern",
    bbox: [10.92, 76.92, 11.05, 77.03],
    dest: "data/raw/road_network/osm_coimbatore_roads.json",
  },
  {
    id: "in_wb_kolkata",
    state_code: "IN-WB",
    state_name: "West Bengal",
    district_name: "Kolkata",
    city_name: "Kolkata",
    region_zone: "Eastern",
    bbox: [22.51, 88.35, 22.58, 88.42],
    dest: "data/raw/road_network/osm_in_wb_kolkata.json",
  },
  {
    id: "in_mp_bhopal",
    state_code: "IN-MP",
    state_name: "Madhya Pradesh",
    district_name: "Bhopal",
    city_name: "Bhopal",
    region_zone: "Central",
    bbox: [23.20, 77.39, 23.26, 77.46],
    dest: "data/raw/road_network/osm_in_mp_bhopal.json",
  },
  {
    id: "in_as_guwahati",
    state_code: "IN-AS",
    state_name: "Assam",
    district_name: "Kamrup Metropolitan",
    city_name: "Guwahati",
    region_zone: "North-Eastern",
    bbox: [26.12, 91.74, 26.18, 91.81],
    dest: "data/raw/road_network/osm_in_as_guwahati.json",
  },
];

const DOWNLOAD_LOG = [];

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function recordLog(entry) {
  DOWNLOAD_LOG.push({
    timestamp: new Date().toISOString(),
    ...entry,
  });
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 30000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        "User-Agent": "RoadBouncer-IndiaPipeline/1.0 (+https://github.com/infinityLoop/RoadBouncer)",
        ...(options.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function probeHead(name, url, notes = "") {
  try {
    const res = await fetchWithTimeout(url, { method: "HEAD" }, 15000);
    const sizeBytes = res.headers.get("content-length");
    const lastModified = res.headers.get("last-modified");
    recordLog({
      dataset: name,
      action: "HEAD_PROBE",
      url,
      status: res.status,
      ok: res.ok,
      contentLengthBytes: sizeBytes ? Number(sizeBytes) : null,
      lastModified,
      notes,
    });
  } catch (err) {
    recordLog({
      dataset: name,
      action: "HEAD_PROBE",
      url,
      status: null,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      notes,
    });
  }
}

async function downloadTextOrJson(name, url, destRelativePath, options = {}, timeoutMs = 45000) {
  const dest = path.join(ROOT, destRelativePath);
  ensureDir(path.dirname(dest));
  try {
    const res = await fetchWithTimeout(url, options, timeoutMs);
    if (!res.ok) {
      const preview = (await res.text()).slice(0, 300);
      recordLog({
        dataset: name,
        action: "DOWNLOAD",
        url,
        dest: destRelativePath,
        status: res.status,
        ok: false,
        error: `HTTP ${res.status}: ${preview}`,
      });
      return false;
    }
    const text = await res.text();
    fs.writeFileSync(dest, text, "utf8");
    const stats = fs.statSync(dest);
    recordLog({
      dataset: name,
      action: "DOWNLOAD",
      url,
      dest: destRelativePath,
      status: res.status,
      ok: true,
      bytes: stats.size,
      sha256: sha256File(dest),
    });
    return true;
  } catch (err) {
    recordLog({
      dataset: name,
      action: "DOWNLOAD",
      url,
      dest: destRelativePath,
      status: null,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

async function downloadBinary(name, url, destRelativePath) {
  const dest = path.join(ROOT, destRelativePath);
  ensureDir(path.dirname(dest));
  try {
    const res = await fetchWithTimeout(url, {}, 600000);
    if (!res.ok) {
      recordLog({ dataset: name, action: "DOWNLOAD", url, status: res.status, ok: false });
      return false;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(dest, buf);
    recordLog({
      dataset: name,
      action: "DOWNLOAD",
      url,
      dest: destRelativePath,
      status: res.status,
      ok: true,
      bytes: buf.length,
    });
    return true;
  } catch (err) {
    recordLog({
      dataset: name,
      action: "DOWNLOAD",
      url,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

async function main() {
  console.log("RoadBouncer India-Wide Dataset Pipeline starting...");

  // 1. Geofabrik India index + boundary GeoJSON + all 6 zonal probes
  await downloadTextOrJson(
    "Geofabrik India Directory",
    "https://download.geofabrik.de/asia/india.html",
    "data/raw/road_network/geofabrik_india_index.html"
  );
  await downloadTextOrJson(
    "Geofabrik India Boundary GeoJSON",
    "https://download.geofabrik.de/asia/india/india.geojson",
    "data/raw/road_network/india_boundary.geojson"
  );

  await probeHead(
    "Geofabrik All-India PBF",
    "https://download.geofabrik.de/asia/india/india-latest.osm.pbf",
    "Full national OSM extract for India (~1.6 GB)."
  );

  for (const zone of GEOFABRIK_ZONES) {
    await probeHead(
      `Geofabrik ${zone} PBF`,
      `https://download.geofabrik.de/asia/india/${zone}/${zone}-latest.osm.pbf`,
      `Official Geofabrik regional extract for ${zone}.`
    );
    await probeHead(
      `Geofabrik ${zone} GeoPackage`,
      `https://download.geofabrik.de/asia/india/${zone}/${zone}-latest-free.gpkg.zip`,
      `Official Geofabrik GeoPackage bundle for ${zone}.`
    );
  }

  // Optional full zone / India PBF downloads via CLI flags
  const zoneArg = process.argv.find((a) => a.startsWith("--zone="));
  if (zoneArg) {
    const zone = zoneArg.split("=")[1];
    if (GEOFABRIK_ZONES.includes(zone)) {
      console.log(`Downloading full PBF for ${zone}...`);
      await downloadBinary(
        `Geofabrik ${zone} PBF`,
        `https://download.geofabrik.de/asia/india/${zone}/${zone}-latest.osm.pbf`,
        `data/raw/road_network/${zone}-latest.osm.pbf`
      );
    }
  }
  if (process.argv.includes("--india-pbf")) {
    console.log("Downloading full india-latest.osm.pbf (~1.6 GB)...");
    await downloadBinary(
      "Geofabrik All-India PBF",
      "https://download.geofabrik.de/asia/india/india-latest.osm.pbf",
      "data/raw/road_network/india-latest.osm.pbf"
    );
  }

  // 2. Multi-State Overpass OSM Corridor Extracts (all 6 zones)
  // Save manifest so process_datasets.mjs knows the exact state/city metadata per extract
  const manifestPath = path.join(RAW_DIR, "road_network", "corridors_manifest.json");
  ensureDir(path.dirname(manifestPath));
  fs.writeFileSync(manifestPath, JSON.stringify(INDIA_CORRIDORS, null, 2), "utf8");

  for (const corridor of INDIA_CORRIDORS) {
    const destFull = path.join(ROOT, corridor.dest);
    if (fs.existsSync(destFull) && fs.statSync(destFull).size > 1000) {
      recordLog({
        dataset: `OSM Corridor ${corridor.state_name} (${corridor.city_name})`,
        action: "CACHED",
        dest: corridor.dest,
        ok: true,
        bytes: fs.statSync(destFull).size,
      });
      continue;
    }

    const [s, w, n, e] = corridor.bbox;
    const query = `[out:json][timeout:45];
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential)$"](${s},${w},${n},${e});
);
out body;
>;
out skel qt;`;

    await downloadTextOrJson(
      `OSM Corridor ${corridor.state_name} (${corridor.city_name})`,
      "https://overpass-api.de/api/interpreter",
      corridor.dest,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(query)}`,
      },
      60000
    );
  }

  // 3. PMGSY GeoSadak, RDD2022, IIT Madras Roboflow, MoRTH & data.gov.in probes
  await downloadTextOrJson(
    "PMGSY GeoSadak OpenData Portal HTML",
    "https://geosadak-pmgsy.nic.in/OpenData",
    "data/raw/rural_roads/geosadak_opendata.html",
    {},
    20000
  );
  await downloadTextOrJson(
    "RDD2022 sekilab/RoadDamageDetector README",
    "https://raw.githubusercontent.com/sekilab/RoadDamageDetector/master/README.md",
    "data/raw/road_damage_images/rdd2022_README.md"
  );
  await downloadTextOrJson(
    "IIT Madras Pothole Dataset Page (Roboflow)",
    "https://universe.roboflow.com/indian-institute-of-technology-madras-xamot/pothole-detection-huf2x",
    "data/raw/road_damage_images/iit_madras_roboflow_page.html"
  );

  if (!process.env.ROBOFLOW_API_KEY) {
    recordLog({
      dataset: "IIT Madras Pothole Dataset Archive",
      action: "SKIPPED_AUTH_REQUIRED",
      url: "https://universe.roboflow.com/indian-institute-of-technology-madras-xamot/pothole-detection-huf2x",
      ok: false,
      error: "ROBOFLOW_API_KEY not set; Roboflow programmatic export requires API key or manual browser download.",
    });
  }

  await downloadTextOrJson(
    "MoRTH Official Portal",
    "https://morth.nic.in/",
    "data/raw/accident_statistics/morth_homepage.html",
    {},
    20000
  );

  if (!process.env.DATA_GOV_API_KEY) {
    recordLog({
      dataset: "data.gov.in MoRTH Accident API",
      action: "SKIPPED_AUTH_REQUIRED",
      url: "https://api.data.gov.in/",
      ok: false,
      error: "DATA_GOV_API_KEY not set; programmatic API access on data.gov.in requires a registered API key.",
    });
  }

  ensureDir(DOCS_DIR);
  fs.writeFileSync(path.join(DOCS_DIR, "download_log.json"), JSON.stringify(DOWNLOAD_LOG, null, 2), "utf8");
  console.log(`Done. Logged ${DOWNLOAD_LOG.length} operations to data/documentation/download_log.json`);
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
