import { useEffect, useMemo, useState } from "react";
import { Building2, Car, Globe2, Info } from "lucide-react";
import type { AuthUser } from "./types";
import { bootstrapIndiaData, type DataBootstrapResult } from "./services/api";
import { DriverSafetyModule } from "./components/DriverSafetyModule";
import { GovernmentModule } from "./components/GovernmentModule";
import { TransparencyModule } from "./components/TransparencyModule";

type ActiveTab = "driver" | "government" | "transparency";

export function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("driver");
  const [selectedStateCode, setSelectedStateCode] = useState<string>("IN-DL");
  const [data, setData] = useState<DataBootstrapResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);

  async function refresh() {
    try {
      const res = await bootstrapIndiaData();
      setData(res);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  const selectedState = useMemo(() => {
    if (!data || selectedStateCode === "ALL") return null;
    return data.states.find((s) => s.state_code === selectedStateCode) || null;
  }, [data, selectedStateCode]);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-asphalt text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-amberSignal text-xs font-black text-asphalt">
                RB
              </span>
              <h1 className="text-lg font-extrabold tracking-tight">RoadBouncer</h1>
              <span className="hidden sm:inline-block rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
                Detect. Protect. Improve.
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              India-wide Smart Road Safety & Infrastructure Intelligence • Team infinityLoop
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* India-Wide State/UT Selector */}
            <label className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs">
              <Globe2 className="h-3.5 w-3.5 text-amber-400" />
              <select
                value={selectedStateCode}
                onChange={(e) => setSelectedStateCode(e.target.value)}
                aria-label="Select Indian State or Union Territory"
                className="bg-transparent text-xs font-medium text-white focus:outline-none"
              >
                <option value="ALL" className="text-slate-900">
                  All India (36 States & UTs)
                </option>
                {data?.states.map((s) => (
                  <option key={s.state_code} value={s.state_code} className="text-slate-900">
                    {s.state_ut_name} ({s.region_zone})
                  </option>
                ))}
              </select>
            </label>

            {data && (
              <span
                className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${
                  data.mode === "live_api"
                    ? "bg-emerald-900/80 text-emerald-300"
                    : "bg-amber-900/70 text-amber-200"
                }`}
              >
                {data.mode === "live_api" ? "Live PostGIS API" : "Static India Seed (Offline Ready)"}
              </span>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="mx-auto flex max-w-7xl gap-1 px-4 pb-2">
          <button
            type="button"
            onClick={() => setActiveTab("driver")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "driver"
                ? "bg-amberSignal text-asphalt"
                : "text-slate-300 hover:bg-slate-800"
            }`}
          >
            <Car className="h-3.5 w-3.5" />
            Driver Safety
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("government")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "government"
                ? "bg-amberSignal text-asphalt"
                : "text-slate-300 hover:bg-slate-800"
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Government Intelligence & Unmet Needs
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("transparency")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === "transparency"
                ? "bg-amberSignal text-asphalt"
                : "text-slate-300 hover:bg-slate-800"
            }`}
          >
            <Info className="h-3.5 w-3.5" />
            Data & Roadmap
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">
        {loading && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
            Loading India-wide road intelligence datasets...
          </div>
        )}
        {loadError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {loadError}
          </div>
        )}

        {data && !loading && (
          <>
            <div className="mb-4 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] text-slate-600">
              <strong>Data Provenance:</strong> {data.seedNotice}
            </div>

            {activeTab === "driver" && (
              <DriverSafetyModule
                dataMode={data.mode}
                selectedState={selectedState}
                hazards={data.hazards}
                speedLimits={data.speedLimits}
                authToken={authToken}
                onRefreshData={refresh}
              />
            )}
            {activeTab === "government" && (
              <GovernmentModule
                dataMode={data.mode}
                selectedState={selectedState}
                states={data.states}
                hazards={data.hazards}
                stateAccidents={data.stateAccidents}
                authToken={authToken}
                authUser={authUser}
                onAuthChange={(tok, usr) => {
                  setAuthToken(tok);
                  setAuthUser(usr);
                }}
                onRefreshData={refresh}
              />
            )}
            {activeTab === "transparency" && <TransparencyModule states={data.states} />}
          </>
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-3 text-center text-[11px] text-slate-500">
        RoadBouncer – Making Roads Safer for Drivers and Smarter for Authorities • Map Data &copy; OpenStreetMap contributors (ODbL) • Sri Krishna Deemed to be University
      </footer>
    </div>
  );
}

export default App;
