import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  Filter,
  Lock,
  Upload,
} from "lucide-react";
import type {
  AccidentRecord,
  AIDetectionRecord,
  AuthUser,
  HazardRecord,
  IndianStateUT,
} from "../types";
import { APP_CONFIG } from "../config";
import {
  listDetectionsApi,
  logInspectionApi,
  logRepairApi,
  loginApi,
  registerApi,
  reviewDetectionApi,
  uploadRoadImageApi,
} from "../services/api";
import { computePriorityScore } from "../utils/geo";
import { LeafletMapView } from "./LeafletMapView";

interface GovernmentModuleProps {
  dataMode: "live_api" | "static_seed_fallback";
  selectedState: IndianStateUT | null;
  states: IndianStateUT[];
  hazards: HazardRecord[];
  stateAccidents: AccidentRecord[];
  authToken: string | null;
  authUser: AuthUser | null;
  onAuthChange: (token: string | null, user: AuthUser | null) => void;
  onRefreshData: () => Promise<void>;
}

function resolveMediaUrl(url?: string | null): string | undefined {
  if (!url) return undefined;
  if (/^https?:\/\//i.test(url) || url.startsWith("data:")) return url;
  return APP_CONFIG.apiBaseUrl ? `${APP_CONFIG.apiBaseUrl}${url.startsWith("/") ? "" : "/"}${url}` : url;
}

export function GovernmentModule({
  dataMode,
  selectedState,
  states,
  hazards,
  stateAccidents,
  authToken,
  authUser,
  onAuthChange,
  onRefreshData,
}: GovernmentModuleProps) {
  const [damageFilter, setDamageFilter] = useState<string>("all");
  const [inspectionFilter, setInspectionFilter] = useState<string>("all");
  const [repairFilter, setRepairFilter] = useState<string>("all");

  // Auth login / register state
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  // Image upload + AI detection state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadRoadName, setUploadRoadName] = useState("");
  const [uploadCityName, setUploadCityName] = useState("");
  const [deviceLat, setDeviceLat] = useState<string>("");
  const [deviceLon, setDeviceLon] = useState<string>("");
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [latestDetection, setLatestDetection] = useState<AIDetectionRecord | null>(null);
  const [detectionQueue, setDetectionQueue] = useState<AIDetectionRecord[]>([]);

  // Per-detection review edits
  const [selectedReviewDet, setSelectedReviewDet] = useState<AIDetectionRecord | null>(null);
  const [reviewClassOverride, setReviewClassOverride] = useState<string>("");
  const [reviewRoadName, setReviewRoadName] = useState<string>("");
  const [reviewLat, setReviewLat] = useState<string>("");
  const [reviewLon, setReviewLon] = useState<string>("");
  const [reviewNotes, setReviewNotes] = useState<string>("");

  // Unmet Road Needs inspection/repair update drawer
  const [activeIssue, setActiveIssue] = useState<HazardRecord | null>(null);
  const [authorityName, setAuthorityName] = useState("");
  const [evidenceText, setEvidenceText] = useState("");
  const [statusNotes, setStatusNotes] = useState("");
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  async function refreshDetections() {
    if (dataMode !== "live_api") {
      setDetectionQueue([]);
      return;
    }
    try {
      const items = await listDetectionsApi();
      setDetectionQueue(items);
    } catch {
      // Ignore if backend unreachable
    }
  }

  useEffect(() => {
    refreshDetections();
  }, [dataMode]);

  const filteredHazards = useMemo(() => {
    return hazards
      .filter((h) => !selectedState || h.state_code === selectedState.state_code)
      .filter((h) => damageFilter === "all" || h.damage_type === damageFilter)
      .filter((h) => inspectionFilter === "all" || h.inspection_status === inspectionFilter)
      .filter((h) => repairFilter === "all" || h.repair_status === repairFilter)
      .map((h) => ({ ...h, computed_priority_score: computePriorityScore(h) }))
      .sort((a, b) => (b.computed_priority_score || 0) - (a.computed_priority_score || 0));
  }, [hazards, selectedState, damageFilter, inspectionFilter, repairFilter]);

  const accidentRows = useMemo(() => {
    const list = selectedState
      ? stateAccidents.filter((a) => a.state_ut_name === selectedState.state_ut_name)
      : stateAccidents.filter((a) => a.data_year === 2023);
    return [...list].sort((a, b) => b.total_accidents - a.total_accidents).slice(0, 12);
  }, [stateAccidents, selectedState]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    if (!APP_CONFIG.apiBaseUrl) {
      setAuthError("Backend API URL (VITE_API_BASE_URL) is not configured.");
      return;
    }
    try {
      if (authMode === "login") {
        const res = await loginApi(email, password);
        onAuthChange(res.access_token, res.user);
      } else {
        const res = await registerApi({
          email,
          full_name: fullName,
          password,
          home_state_code: selectedState?.state_code,
        });
        onAuthChange(res.access_token, res.user);
      }
      setPassword("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed.");
    }
  }

  function handleAttachDeviceGps() {
    if (!("geolocation" in navigator)) {
      setUploadError("Geolocation is unavailable on this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDeviceLat(pos.coords.latitude.toFixed(6));
        setDeviceLon(pos.coords.longitude.toFixed(6));
        setUploadError(null);
      },
      (err) => setUploadError(`Could not obtain device GPS: ${err.message}`)
    );
  }

  async function handleImageUpload(e: React.FormEvent) {
    e.preventDefault();
    setUploadError(null);
    if (!uploadFile) {
      setUploadError("Select a JPEG, PNG, or WebP road image first.");
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp"].includes(uploadFile.type)) {
      setUploadError("Unsupported file type. Only JPEG, PNG, and WebP are accepted.");
      return;
    }
    if (uploadFile.size > 10 * 1024 * 1024) {
      setUploadError("File exceeds 10 MB limit.");
      return;
    }
    if (!APP_CONFIG.apiBaseUrl) {
      setUploadError(
        "Live AI upload requires a connected FastAPI backend (set VITE_API_BASE_URL)."
      );
      return;
    }

    setUploadBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", uploadFile);
      if (selectedState) {
        fd.append("state_code", selectedState.state_code);
        fd.append("state_name", selectedState.state_ut_name);
      }
      if (uploadCityName.trim()) fd.append("city_name", uploadCityName.trim());
      if (uploadRoadName.trim()) fd.append("road_name_input", uploadRoadName.trim());
      if (deviceLat && deviceLon) {
        fd.append("device_latitude", deviceLat);
        fd.append("device_longitude", deviceLon);
        fd.append("location_source", "device_gps");
      } else {
        fd.append("location_source", "none");
      }
      const det = await uploadRoadImageApi(fd, authToken);
      setLatestDetection(det);
      openReviewDrawer(det);
      await refreshDetections();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploadBusy(false);
    }
  }

  function openReviewDrawer(det: AIDetectionRecord) {
    setSelectedReviewDet(det);
    setReviewClassOverride(det.corrected_damage_class || det.primary_damage_class || "pothole");
    setReviewRoadName(det.road_name_input || uploadRoadName || "");
    setReviewLat(det.device_latitude != null ? String(det.device_latitude) : deviceLat || "");
    setReviewLon(det.device_longitude != null ? String(det.device_longitude) : deviceLon || "");
    setReviewNotes(det.review_notes || "");
  }

  async function handleReviewDetection(
    det: AIDetectionRecord,
    status: "accepted" | "rejected" | "needs_verification",
    promote: boolean
  ) {
    if (!authToken) {
      setUploadError("Sign in as an inspector, authority, or admin to review detections.");
      return;
    }
    try {
      await reviewDetectionApi(
        det.detection_id,
        {
          review_status: status,
          corrected_damage_class: reviewClassOverride || undefined,
          promote_to_hazard: promote,
          verified_road_name: reviewRoadName || det.road_name_input || "Verified Road Segment",
          verified_latitude: reviewLat ? Number(reviewLat) : det.device_latitude ?? undefined,
          verified_longitude: reviewLon ? Number(reviewLon) : det.device_longitude ?? undefined,
          state_code: det.state_code || selectedState?.state_code,
          state_name: det.state_name || selectedState?.state_ut_name,
          city_name: det.city_name || uploadCityName || undefined,
          review_notes: reviewNotes || `Reviewed by ${authUser?.full_name}`,
        },
        authToken
      );
      setActionMsg(`Detection ${det.detection_id.slice(0, 8)} marked as ${status}.`);
      setSelectedReviewDet(null);
      await Promise.all([refreshDetections(), onRefreshData()]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Review failed.");
    }
  }

  async function handleStatusUpdate(
    issueId: string,
    kind: "inspect" | "repair",
    statusValue: string
  ) {
    if (!authToken) {
      setActionMsg("Sign in as an inspector or authority user to save updates to PostgreSQL.");
      return;
    }
    try {
      if (kind === "inspect") {
        await logInspectionApi(
          issueId,
          {
            inspection_status: statusValue,
            responsible_authority: authorityName.trim() || undefined,
            inspection_notes: statusNotes.trim() || "Updated via Government Intelligence Dashboard",
          },
          authToken
        );
      } else {
        await logRepairApi(
          issueId,
          {
            repair_status: statusValue,
            responsible_authority: authorityName.trim() || undefined,
            confirmation_evidence: evidenceText.trim() || undefined,
            repair_notes: statusNotes.trim() || "Updated via Government Intelligence Dashboard",
          },
          authToken
        );
      }
      setActionMsg(`Updated ${issueId.slice(0, 8)} -> ${statusValue}`);
      setActiveIssue(null);
      setEvidenceText("");
      setStatusNotes("");
      await onRefreshData();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Status update failed.");
    }
  }

  const mapCenterLat = selectedState?.center_lat ?? 22.5937;
  const mapCenterLon = selectedState?.center_lon ?? 78.9629;
  const mapZoom = selectedState ? 10 : 5;

  return (
    <div className="space-y-5">
      {/* Unmet Road Needs Notice */}
      <div className="rounded-xl border border-slate-300 bg-slate-900 px-4 py-3 text-xs text-slate-100 flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-bold text-amber-400">Unmet Road Needs & Decision Support:</span>{" "}
          Priority scores (0–100) assist inspection scheduling and are{" "}
          <strong>not</strong> a validated accident prediction model.{" "}
          <code>Repair Status Unknown</code> means repair records are missing —{" "}
          <strong>it does not prove authority neglect</strong>.
        </div>
        <span className="rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-300">
          States Loaded: {states.filter((s) => s.road_network_coverage !== "not_loaded").length} /{" "}
          {states.length} (Corridor Samples) + 36 MoRTH Stats
        </span>
      </div>

      {/* Filters + Map + MoRTH Stats */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <Filter className="h-4 w-4 text-slate-500" />
            <select
              value={damageFilter}
              onChange={(e) => setDamageFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Damage Types</option>
              <option value="pothole">Pothole</option>
              <option value="longitudinal_crack">Longitudinal Crack</option>
              <option value="transverse_crack">Transverse Crack</option>
              <option value="crocodile_crack">Crocodile Crack</option>
              <option value="damaged_road_section">Damaged Road Section</option>
              <option value="waterlogging">Waterlogging</option>
              <option value="obstruction">Obstruction</option>
            </select>
            <select
              value={inspectionFilter}
              onChange={(e) => setInspectionFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Inspection Statuses</option>
              <option value="Needs Inspection">Needs Inspection</option>
              <option value="Awaiting Verification">Awaiting Verification</option>
              <option value="Inspection Completed">Inspection Completed</option>
            </select>
            <select
              value={repairFilter}
              onChange={(e) => setRepairFilter(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            >
              <option value="all">All Repair Statuses</option>
              <option value="Repair Status Unknown">Repair Status Unknown</option>
              <option value="Repair Scheduled">Repair Scheduled</option>
              <option value="Repair Confirmed">Repair Confirmed</option>
            </select>
          </div>

          <LeafletMapView
            centerLat={mapCenterLat}
            centerLon={mapCenterLon}
            zoom={mapZoom}
            hazards={filteredHazards}
            heightClass="h-[380px]"
          />
        </div>

        {/* MoRTH State/UT Official Accident Stats */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <BarChart3 className="h-4 w-4 text-sky-600" />
            Official MoRTH Accident Statistics
          </h2>
          <p className="text-[11px] text-slate-500">
            Source: MoRTH Transport Research Wing (2022–2023). Aggregate state/UT counts only (no fabricated crash coordinates).
          </p>
          <div className="max-h-[320px] overflow-y-auto divide-y divide-slate-100">
            {accidentRows.length === 0 ? (
              <p className="py-4 text-xs text-slate-500">
                No accident records currently imported in PostgreSQL (awaiting source validation).
              </p>
            ) : (
              accidentRows.map((row) => (
                <div
                  key={`${row.state_ut_name}-${row.data_year}`}
                  className="py-2 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{row.state_ut_name}</div>
                    <div className="text-[11px] text-slate-500">
                      Year {row.data_year} • {row.road_category}
                    </div>
                  </div>
                  <div className="text-right tabular-nums">
                    <div className="font-bold text-slate-900">
                      {row.total_accidents.toLocaleString()}
                    </div>
                    <div className="text-[11px] text-red-700">
                      {row.persons_killed.toLocaleString()} killed
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Image Upload + AI Detection + Reviewer Auth */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Camera className="h-4 w-4 text-amber-600" />
            Road Image Upload & YOLO Damage Detection
          </h2>
          <p className="text-[11px] text-slate-500">
            Supports pothole & crack classes only. Coordinates are never guessed from image pixels; attach device GPS or verified road info.
          </p>
          <form onSubmit={handleImageUpload} className="space-y-2.5">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-900 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white"
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                value={uploadRoadName}
                onChange={(e) => setUploadRoadName(e.target.value)}
                placeholder="Road / Corridor Name"
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              <input
                type="text"
                value={uploadCityName}
                onChange={(e) => setUploadCityName(e.target.value)}
                placeholder="City / District"
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={deviceLat}
                onChange={(e) => setDeviceLat(e.target.value)}
                placeholder="Device Latitude (optional)"
                className="w-36 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <input
                type="text"
                value={deviceLon}
                onChange={(e) => setDeviceLon(e.target.value)}
                placeholder="Device Longitude (optional)"
                className="w-36 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={handleAttachDeviceGps}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-50"
              >
                Use Device GPS
              </button>
            </div>
            <button
              type="submit"
              disabled={uploadBusy}
              className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {uploadBusy ? "Analyzing..." : "Upload & Run AI Detection"}
            </button>
          </form>

          {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}

          {latestDetection && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2 text-xs">
              <div className="font-bold text-amber-950">
                AI Prediction Only ({latestDetection.review_status}) — Not a Confirmed Public Hazard
              </div>
              <div>
                Model: <code>{latestDetection.model_name}</code> | Weights:{" "}
                <code>{latestDetection.weights_origin || latestDetection.model_mode}</code>
              </div>
              <div>
                Primary Class: <b>{latestDetection.primary_damage_class || "None detected"}</b> |
                Max Confidence:{" "}
                <b>
                  {latestDetection.max_confidence != null
                    ? `${Math.round(latestDetection.max_confidence * 100)}%`
                    : "N/A"}
                </b>
              </div>
              {latestDetection.annotated_image_url && (
                <img
                  src={resolveMediaUrl(latestDetection.annotated_image_url)}
                  alt="AI annotated road surface"
                  className="max-h-48 rounded border border-amber-200 object-contain"
                />
              )}
              {latestDetection.storage_notice && (
                <div className="text-[11px] text-amber-800">{latestDetection.storage_notice}</div>
              )}
            </div>
          )}
        </div>

        {/* Authority / Inspector Auth */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Lock className="h-4 w-4 text-slate-700" />
              User & Authority Authentication
            </h2>
            {!authUser && (
              <div className="flex rounded-lg border border-slate-200 text-[11px]">
                <button
                  type="button"
                  onClick={() => setAuthMode("login")}
                  className={`px-2.5 py-1 rounded-l-lg ${authMode === "login" ? "bg-slate-900 text-white" : ""}`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMode("register")}
                  className={`px-2.5 py-1 rounded-r-lg ${authMode === "register" ? "bg-slate-900 text-white" : ""}`}
                >
                  Driver Sign Up
                </button>
              </div>
            )}
          </div>
          {authUser ? (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-xs space-y-2">
              <div className="flex items-center gap-2 font-semibold text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Signed in as {authUser.full_name} ({authUser.role})
              </div>
              <p className="text-emerald-800">
                {["inspector", "authority", "admin"].includes(authUser.role)
                  ? "Authorised to review AI detections, log inspections, and confirm repair evidence."
                  : "Signed in as driver (can submit community reports; review/inspection requires inspector/authority role)."}
              </p>
              <button
                type="button"
                onClick={() => onAuthChange(null, null)}
                className="rounded border border-emerald-300 bg-white px-3 py-1 text-xs font-medium text-emerald-900"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <form onSubmit={handleAuthSubmit} className="space-y-2.5">
              {authMode === "register" && (
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              )}
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Email"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password (min 8 characters)"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                {authMode === "login" ? "Sign In" : "Create Driver Account"}
              </button>
              {authError && <p className="text-xs text-red-600">{authError}</p>}
            </form>
          )}
        </div>
      </div>

      {/* Persistent AI Detection Review Queue */}
      {dataMode === "live_api" && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Eye className="h-4 w-4 text-amber-600" />
              AI Detection Review Queue ({detectionQueue.length})
            </h2>
            <button
              type="button"
              onClick={refreshDetections}
              className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50"
            >
              Refresh Queue
            </button>
          </div>
          {detectionQueue.length === 0 ? (
            <p className="text-xs text-slate-500">
              No uploaded AI detections in queue yet. Upload a road image above to test detection and review.
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {detectionQueue.map((det) => (
                <div
                  key={det.detection_id}
                  className="rounded-lg border border-slate-200 p-3 text-xs space-y-2"
                >
                  {(det.annotated_image_url || det.image_storage_url) && (
                    <img
                      src={resolveMediaUrl(det.annotated_image_url || det.image_storage_url)}
                      alt="Submitted road surface"
                      className="h-36 w-full rounded object-cover bg-slate-100"
                    />
                  )}
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">
                      {det.primary_damage_class || "No damage detected"}
                    </span>
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                      {det.review_status}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Conf:{" "}
                    {det.max_confidence != null
                      ? `${Math.round(det.max_confidence * 100)}%`
                      : "N/A"}{" "}
                    • {det.road_name_input || "Unspecified road"}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    GPS: {det.device_latitude ?? "None"}, {det.device_longitude ?? "None"} (
                    {det.location_source})
                  </div>
                  {authUser && ["inspector", "authority", "admin"].includes(authUser.role) && (
                    <button
                      type="button"
                      onClick={() => openReviewDrawer(det)}
                      className="w-full rounded bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                    >
                      Review / Verify
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {selectedReviewDet && (
            <div className="rounded-xl border-2 border-amber-400 bg-amber-50 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-950">
                  Review AI Detection {selectedReviewDet.detection_id.slice(0, 8)}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedReviewDet(null)}
                  className="text-slate-600 underline"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <select
                  value={reviewClassOverride}
                  onChange={(e) => setReviewClassOverride(e.target.value)}
                  className="rounded border border-slate-300 bg-white px-2 py-1.5"
                >
                  <option value="pothole">pothole</option>
                  <option value="longitudinal_crack">longitudinal_crack</option>
                  <option value="transverse_crack">transverse_crack</option>
                  <option value="crocodile_crack">crocodile_crack</option>
                  <option value="damaged_road_section">damaged_road_section</option>
                </select>
                <input
                  type="text"
                  value={reviewRoadName}
                  onChange={(e) => setReviewRoadName(e.target.value)}
                  placeholder="Verified Road Name"
                  className="rounded border border-slate-300 bg-white px-2 py-1.5"
                />
                <input
                  type="text"
                  value={reviewLat}
                  onChange={(e) => setReviewLat(e.target.value)}
                  placeholder="Verified Latitude"
                  className="rounded border border-slate-300 bg-white px-2 py-1.5"
                />
                <input
                  type="text"
                  value={reviewLon}
                  onChange={(e) => setReviewLon(e.target.value)}
                  placeholder="Verified Longitude"
                  className="rounded border border-slate-300 bg-white px-2 py-1.5"
                />
              </div>
              <input
                type="text"
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Reviewer verification notes"
                className="w-full rounded border border-slate-300 bg-white px-2 py-1.5"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleReviewDetection(selectedReviewDet, "accepted", true)}
                  className="rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                >
                  Accept & Publish Verified Hazard
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewDetection(selectedReviewDet, "needs_verification", false)}
                  className="rounded bg-amber-600 px-3 py-1.5 font-semibold text-white"
                >
                  Mark Needs Verification
                </button>
                <button
                  type="button"
                  onClick={() => handleReviewDetection(selectedReviewDet, "rejected", false)}
                  className="rounded bg-red-600 px-3 py-1.5 font-semibold text-white"
                >
                  Reject False Positive
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Unmet Road Needs Queue */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <ClipboardCheck className="h-4 w-4 text-emerald-600" />
            Unmet Road Needs & Inspection Prioritisation Queue ({filteredHazards.length})
          </h2>
          {actionMsg && <span className="text-xs font-medium text-sky-700">{actionMsg}</span>}
        </div>

        {activeIssue && (
          <div className="rounded-lg border border-sky-300 bg-sky-50 p-3 text-xs space-y-2">
            <div className="flex items-center justify-between font-semibold text-sky-950">
              <span>Update Inspection / Repair Record: {activeIssue.road_name}</span>
              <button type="button" onClick={() => setActiveIssue(null)} className="underline">
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <input
                type="text"
                value={authorityName}
                onChange={(e) => setAuthorityName(e.target.value)}
                placeholder="Responsible Authority (e.g. Municipal Engg)"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <input
                type="text"
                value={evidenceText}
                onChange={(e) => setEvidenceText(e.target.value)}
                placeholder="Confirmation Evidence / Work Order Ref"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
              <input
                type="text"
                value={statusNotes}
                onChange={(e) => setStatusNotes(e.target.value)}
                placeholder="Inspection or repair notes"
                className="rounded border border-slate-300 bg-white px-2.5 py-1.5"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  handleStatusUpdate(activeIssue.issue_id, "inspect", "Inspection Completed")
                }
                className="rounded bg-slate-900 px-3 py-1.5 font-semibold text-white"
              >
                Save: Inspection Completed
              </button>
              <button
                type="button"
                onClick={() =>
                  handleStatusUpdate(activeIssue.issue_id, "repair", "Repair Scheduled")
                }
                className="rounded bg-amber-600 px-3 py-1.5 font-semibold text-white"
              >
                Save: Repair Scheduled
              </button>
              <button
                type="button"
                onClick={() =>
                  handleStatusUpdate(activeIssue.issue_id, "repair", "Repair Confirmed")
                }
                className="rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white"
              >
                Save: Repair Confirmed
              </button>
            </div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-xs">
            <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-600">
              <tr>
                <th className="px-3 py-2">Priority Score (Decision Support)</th>
                <th className="px-3 py-2">Location & Road</th>
                <th className="px-3 py-2">Damage & Source</th>
                <th className="px-3 py-2">Inspection Status</th>
                <th className="px-3 py-2">Repair Status</th>
                <th className="px-3 py-2">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredHazards.map((h) => (
                <tr key={h.issue_id} className="hover:bg-slate-50">
                  <td className="px-3 py-2.5 font-bold text-slate-900 tabular-nums">
                    {h.computed_priority_score}/100
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900">{h.road_name}</div>
                    <div className="text-[11px] text-slate-500">
                      {[h.city_name, h.state_name].filter(Boolean).join(", ")}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div>
                      {h.damage_type.replace(/_/g, " ")} ({h.severity})
                    </div>
                    <div className="text-[11px] text-slate-500">
                      <code>{h.source_type}</code> • {h.verification_status}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="rounded bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-900">
                      {h.inspection_status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] font-medium ${
                        h.repair_status === "Repair Confirmed"
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-slate-100 text-slate-800"
                      }`}
                    >
                      {h.repair_status}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => setActiveIssue(h)}
                      className="rounded border border-slate-300 px-2.5 py-1 text-[11px] font-medium hover:bg-slate-100"
                    >
                      Update Status
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
