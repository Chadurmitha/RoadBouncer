/**
 * RoadBouncer – Download standalone `uv` (Python manager), `RDD2022_India.zip`,
 * DataMeet PMGSY-GeoSadak metadata, and MoRTH Road Accidents 2023 PDF.
 * Requires zero API keys and zero admin privileges.
 */

import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

async function downloadFile(url, destPath, label) {
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 50000) {
    console.log(`[CACHED] ${label}: ${destPath} (${fs.statSync(destPath).size} bytes)`);
    return true;
  }
  console.log(`[DOWNLOADING] ${label} from ${url}...`);
  const res = await fetch(url, {
    headers: { "User-Agent": "RoadBouncer-Bootstrap/1.0" },
  });
  if (!res.ok || !res.body) {
    console.warn(`[WARN] Failed ${label}: HTTP ${res.status}`);
    return false;
  }
  const tmpPath = `${destPath}.part`;
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmpPath));
  fs.renameSync(tmpPath, destPath);
  console.log(`[OK] ${label}: ${fs.statSync(destPath).size} bytes`);
  return true;
}

async function main() {
  // 1. Standalone uv binary
  await downloadFile(
    "https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-pc-windows-msvc.zip",
    path.join(ROOT, ".tools", "uv.zip"),
    "uv standalone binary"
  );

  // 2. RDD2022 India dataset (502.3 MB)
  await downloadFile(
    "https://bigdatacup.s3.ap-northeast-1.amazonaws.com/2022/CRDDC2022/RDD2022/Country_Specific_Data_CRDDC2022/RDD2022_India.zip",
    path.join(ROOT, "data", "raw", "road_damage_images", "RDD2022_India.zip"),
    "RDD2022 India dataset (502.3 MB)"
  );

  // 3. DataMeet PMGSY-GeoSadak repo README & directory listing
  await downloadFile(
    "https://raw.githubusercontent.com/datameet/pmgsy-geosadak/master/README.md",
    path.join(ROOT, "data", "raw", "rural_roads", "datameet_pmgsy_README.md"),
    "DataMeet PMGSY-GeoSadak README"
  );
  await downloadFile(
    "https://api.github.com/repos/datameet/pmgsy-geosadak/contents",
    path.join(ROOT, "data", "raw", "rural_roads", "datameet_pmgsy_contents.json"),
    "DataMeet PMGSY-GeoSadak contents index"
  );

  // 4. Official MoRTH Road Accidents in India 2023 PDF
  await downloadFile(
    "https://morth.nic.in/sites/default/files/Road_Accidents_2023.pdf",
    path.join(ROOT, "data", "raw", "accident_statistics", "Road_Accidents_2023.pdf"),
    "MoRTH Road Accidents in India 2023 PDF"
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
