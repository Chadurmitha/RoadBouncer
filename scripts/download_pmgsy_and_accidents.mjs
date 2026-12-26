/**
 * RoadBouncer – Download Open PMGSY GeoSadak (DataMeet) & Accident CSVs
 * Zero API keys required.
 */

import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

async function download(url, destRel) {
  const dest = path.join(ROOT, destRel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (fs.existsSync(dest) && fs.statSync(dest).size > 1000) {
    return { dest: destRel, ok: true, cached: true, bytes: fs.statSync(dest).size };
  }
  const res = await fetch(url, { headers: { "User-Agent": "RoadBouncer-DataPipeline/1.0" } });
  if (!res.ok || !res.body) {
    return { dest: destRel, ok: false, status: res.status };
  }
  const tmp = `${dest}.part`;
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
  fs.renameSync(tmp, dest);
  return { dest: destRel, ok: true, cached: false, bytes: fs.statSync(dest).size };
}

async function main() {
  const targets = [
    // PMGSY GeoSadak Master Table + Multi-Zone Rural Road Shapefiles (GODL)
    [
      "https://raw.githubusercontent.com/datameet/pmgsy-geosadak/master/data/MasterData.xls",
      "data/raw/rural_roads/pmgsy_MasterData.xls",
    ],
    [
      "https://raw.githubusercontent.com/datameet/pmgsy-geosadak/master/data/Road_DRRP/Haryana.zip",
      "data/raw/rural_roads/Road_DRRP_Haryana.zip",
    ],
    [
      "https://raw.githubusercontent.com/datameet/pmgsy-geosadak/master/data/Road_DRRP/Punjab.zip",
      "data/raw/rural_roads/Road_DRRP_Punjab.zip",
    ],
    [
      "https://raw.githubusercontent.com/datameet/pmgsy-geosadak/master/data/Road_DRRP/Ladakh.zip",
      "data/raw/rural_roads/Road_DRRP_Ladakh.zip",
    ],
    [
      "https://raw.githubusercontent.com/datameet/pmgsy-geosadak/master/data/Road_DRRP/Mizoram.zip",
      "data/raw/rural_roads/Road_DRRP_Mizoram.zip",
    ],
    // Open historical MoRTH/OGD state-wise accident CSV (no API key required)
    [
      "https://raw.githubusercontent.com/ChinmoyRaj123/Analysis-of-Road-Accidents-in-India/master/Road_Accidents_2017-Annexure.csv",
      "data/raw/accident_statistics/ogd_road_accidents_annexure_check.csv",
    ],
  ];

  const results = [];
  for (const [url, dest] of targets) {
    results.push(await download(url, dest));
  }
  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
