"""India-Wide States/UTs, Accident Statistics, Road Segments, and Speed-Limit Endpoints."""

from fastapi import APIRouter, Query

from app.db import get_db_conn

router = APIRouter(prefix="/api", tags=["india-data"])


@router.get("/states")
def list_indian_states_and_coverage() -> dict:
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute("SELECT * FROM vw_india_state_coverage_summary;")
        rows = cur.fetchall()
    return {
        "total_jurisdictions": len(rows),
        "coverage_disclaimer": (
            "Road network and hazard coverage varies across Indian states/UTs and is explicitly "
            "tracked per jurisdiction. Missing data does not imply absence of road issues."
        ),
        "states": rows,
    }


@router.get("/accidents")
def list_accident_statistics(
    state_code: str | None = None,
    data_year: int | None = None,
) -> dict:
    clauses = []
    params: list = []
    if state_code:
        clauses.append("state_code = %s")
        params.append(state_code)
    if data_year:
        clauses.append("data_year = %s")
        params.append(data_year)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT accident_record_id, publication_year, data_year, granularity,
                   state_code, state_ut_name, city_or_district, road_category,
                   total_accidents, fatal_accidents, persons_killed, persons_injured,
                   latitude, longitude, notes
            FROM accident_records
            {where_sql}
            ORDER BY data_year DESC, total_accidents DESC NULLS LAST
            """,
            params,
        )
        rows = cur.fetchall()
    return {
        "source": "MoRTH Road Accidents in India (Transport Research Wing)",
        "spatial_note": "Aggregate official statistics; point coordinates are NULL unless explicitly published.",
        "count": len(rows),
        "records": rows,
    }


@router.get("/road-segments")
def list_road_segments(
    state_code: str | None = None,
    city_name: str | None = None,
    limit: int = Query(default=200, ge=1, le=1000),
) -> dict:
    clauses = []
    params: list = []
    if state_code:
        clauses.append("state_code = %s")
        params.append(state_code)
    if city_name:
        clauses.append("LOWER(city_name) = LOWER(%s)")
        params.append(city_name)

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    params.append(limit)
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT road_segment_id, external_id, road_name, road_ref, highway_class,
                   surface_type, lanes, state_code, state_name, district_name,
                   city_name, region_zone, ST_AsGeoJSON(geom)::json AS geometry
            FROM road_segments
            {where_sql}
            LIMIT %s
            """,
            params,
        )
        rows = cur.fetchall()
    return {"count": len(rows), "segments": rows}


@router.get("/speed-limits")
def list_speed_limits(state_code: str | None = None) -> dict:
    clauses = ["validity_status <> 'expired_or_superseded'"]
    params: list = []
    if state_code:
        clauses.append("state_code = %s")
        params.append(state_code)
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            f"""
            SELECT speed_limit_id, road_segment_id, road_name_override,
                   state_code, state_name, district_name, city_name,
                   applicable_speed_limit, unit, vehicle_category,
                   source, verification_date, validity_status, notes,
                   ST_AsGeoJSON(geom)::json AS geometry
            FROM speed_limits
            WHERE {' AND '.join(clauses)}
            ORDER BY state_name NULLS LAST, speed_limit_id
            """,
            params,
        )
        rows = cur.fetchall()
    return {
        "disclaimer": (
            "Includes only verified road-specific limits or explicitly labelled demo_verified fixtures. "
            "Generic national ceilings are never substituted for missing road signs."
        ),
        "count": len(rows),
        "speed_limits": rows,
    }


@router.get("/speed-limits/lookup")
def lookup_speed_limit(
    lat: float = Query(ge=6.0, le=37.5),
    lon: float = Query(ge=68.0, le=97.5),
    radius_m: float = Query(default=150.0, ge=10.0, le=2000.0),
) -> dict:
    with get_db_conn() as conn, conn.cursor() as cur:
        cur.execute(
            """
            SELECT speed_limit_id, road_name_override, state_code, state_name, city_name,
                   applicable_speed_limit, unit, vehicle_category,
                   source, verification_date, validity_status, notes,
                   ST_Distance(
                       geom::geography,
                       ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography
                   ) AS distance_meters
            FROM speed_limits
            WHERE geom IS NOT NULL
              AND validity_status IN ('verified_posted', 'verified_osm_tag', 'demo_verified')
              AND ST_DWithin(
                  geom::geography,
                  ST_SetSRID(ST_MakePoint(%s, %s), 4326)::geography,
                  %s
              )
            ORDER BY distance_meters ASC
            LIMIT 1
            """,
            (lon, lat, lon, lat, radius_m),
        )
        match = cur.fetchone()

    if not match:
        return {
            "available": False,
            "message": "Verified speed limit unavailable for this road location.",
            "speed_limit": None,
        }
    return {"available": True, "speed_limit": match}
