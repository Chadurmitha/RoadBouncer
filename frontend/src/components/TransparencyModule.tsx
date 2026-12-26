import { Cpu, Database, ShieldCheck } from "lucide-react";
import type { IndianStateUT } from "../types";

interface TransparencyModuleProps {
  states: IndianStateUT[];
  osmMaxspeedCount?: number;
}

export function TransparencyModule({ states }: TransparencyModuleProps) {
  const sampleStates = states.filter((s) => s.road_network_coverage !== "not_loaded");

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Database className="h-4 w-4 text-sky-600" />
            Data Sources & Licences
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-600">
            <li><strong>OpenStreetMap / Geofabrik India:</strong> ODbL 1.0 (51,579 road segments sampled across all 6 zones)</li>
            <li><strong>PMGSY GeoSadak:</strong> GODL (rural roads GIS architecture ready)</li>
            <li><strong>MoRTH Road Accidents (2022–2024):</strong> GODL (all 28 States + 8 UTs aggregate statistics)</li>
            <li><strong>RDD2022 & IIT Madras Datasets:</strong> CC BY-SA 4.0 / Roboflow (AI training/eval only)</li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Strict Non-Fabrication Rules
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-600">
            <li>No generic national speed limits presented as posted road signs.</li>
            <li>No AI detection becomes a public hazard without human verification.</li>
            <li>No GPS coordinates inferred from ordinary photographs.</li>
            <li><code>Repair Status Unknown</code> never implies authority neglect.</li>
          </ul>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-amber-950">
            <Cpu className="h-4 w-4 text-amber-700" />
            Future Smart Dashcam (Proposed Concept)
          </h3>
          <p className="text-xs text-amber-900">
            <strong>Not yet implemented:</strong> Proposed Phase 8 edge hardware (Raspberry Pi / Jetson + camera + GNSS) will perform on-device damage screening, redact faces/plates prior to upload, and route candidates to human review.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-2">
        <h3 className="text-sm font-bold text-slate-900">
          India-Wide Jurisdiction Coverage Matrix ({states.length} States & Union Territories)
        </h3>
        <p className="text-xs text-slate-500">
          All 36 States/UTs are supported in PostgreSQL + PostGIS. Road network corridors are currently sampled in {sampleStates.length} states across all 6 zones; MoRTH accident statistics cover all 36 jurisdictions.
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 pt-2">
          {states.map((s) => (
            <div
              key={s.state_code}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs flex items-center justify-between"
            >
              <div>
                <div className="font-semibold text-slate-900">{s.state_ut_name}</div>
                <div className="text-[10px] text-slate-500">{s.region_zone} Zone</div>
              </div>
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                  s.road_network_coverage === "corridor_sample"
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {s.road_network_coverage === "corridor_sample" ? "OSM Sample + MoRTH" : "MoRTH Stats"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
