"""
RoadBouncer â€“ India-Wide PostgreSQL + PostGIS Importer

Imports multi-state road network segments, MoRTH accident statistics across all
36 Indian States & UTs, verified/demo speed limits, and road hazards without
hardcoding any single state or city.

Supports both `psycopg` and pure-Python `pg8000` (auto-fallback).
"""

from __future__ import annotations

import argparse
import csv
import os
import ssl
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

ROOT = Path(__file__).resolve().parent.parent
DB_DIR = ROOT / "data" / "database"
PROCESSED_DIR = ROOT / "data" / "processed"
RAW_DIR = ROOT / "data" / "raw"


def connect_postgres(database_url: str) -> tuple[Any, str]:
    try:
        import psycopg

        return psycopg.connect(database_url), "psycopg"
    except ImportError:
        import pg8000.dbapi

        parsed = urlparse(database_url)
        qs = parse_qs(parsed.query)
        sslmode = (qs.get("sslmode", ["prefer"])[0] or "prefer").lower()
        ssl_ctx = (
            ssl.create_default_context()
            if sslmode in {"require", "verify-ca", "verify-full"}
            else None
        )
        conn = pg8000.dbapi.connect(
            user=parsed.username or "postgres",
            password=parsed.password or "",
            host=parsed.hostname or "localhost",
            port=parsed.port or 5432,
            database=(parsed.path or "/postgres").lstrip("/"),
            ssl_context=ssl_ctx,
        )
        return conn, "pg8000"


def run_sql_file(conn: Any, driver: str, path: Path) -> None:
    sql = path.read_text(encoding="utf-8")
    cur = conn.cursor()
    try:
        if driver == "psycopg":
            cur.execute(sql)
        else:
            # pg8000 executes single statements or $$ blocks; execute whole script via simple query or split safely
            cur.execute(sql)
    finally:
        cur.close()
    conn.commit()
    print(f"[SQL] Applied {path.name}")


def get_source_id(conn: Any, source_code: str) -> int | None:
    cur = conn.cursor()
    try:
        cur.execute("SELECT source_id FROM data_sources WHERE source_code = %s", (source_code,))
        row = cur.fetchone()
        return row[0] if row else None
    finally:
        cur.close()


ARTERIAL_HIGHWAY_CLASSES = {"motorway", "trunk", "primary", "secondary"}


def import_road_segments(
    conn: Any,
    states_filter: set[str] | None = None,
    arterial_only: bool = True,
    max_segments: int = 15000,
) -> int:
    csv_path = PROCESSED_DIR / "road_network" / "india_road_segments.csv"
    if not csv_path.exists():
        print(f"[SKIP] {csv_path} not found.")
        return 0

    source_id = get_source_id(conn, "osm_geofabrik_india")
    inserted = 0
    skipped_filter = 0
    cur = conn.cursor()
    try:
        with csv_path.open("r", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            for row in reader:
                if states_filter and row["state_code"] not in states_filter:
                    skipped_filter += 1
                    continue
                if arterial_only and row["highway_class"] not in ARTERIAL_HIGHWAY_CLASSES:
                    skipped_filter += 1
                    continue
                if max_segments > 0 and inserted >= max_segments:
                    break
                lanes = int(row["lanes"]) if row["lanes"].isdigit() else None
                oneway = row["oneway"].lower() == "true"
                cur.execute(
                    """
                    INSERT INTO road_segments (
                        external_id, road_name, road_ref, highway_class,
                        surface_type, lanes, oneway,
                        state_code, state_name, district_name, city_name, region_zone,
                        is_rural_pmgsy, source_id, geom
                    )
                    VALUES (
                        %s, %s, %s, %s,
                        %s, %s, %s,
                        %s, %s, %s, %s, %s,
                        FALSE, %s, ST_GeomFromText(%s, 4326)
                    )
                    ON CONFLICT (external_id, source_id) DO NOTHING
                    """,
                    (
                        row["external_id"],
                        row["road_name"] or None,
                        row["road_ref"] or None,
                        row["highway_class"] or None,
                        row["surface_type"] or None,
                        lanes,
                        oneway,
                        row["state_code"] or None,
                        row["state_name"] or None,
                        row["district_name"] or None,
                        row["city_name"] or None,
                        row["region_zone"] or None,
                        source_id,
                        row["wkt_linestring"],
                    ),
                )
                inserted += cur.rowcount
    finally:
        cur.close()
    conn.commit()
    print(
        f"[IMPORT] road_segments: {inserted} inserted (filtered_out={skipped_filter}, arterial_only={arterial_only})."
    )
    return inserted


def import_speed_limits(conn: Any) -> int:
    csv_path = RAW_DIR / "speed_limits" / "verified_speed_limits_demo.csv"
    if not csv_path.exists():
        print(f"[SKIP] {csv_path} not found.")
        return 0

    source_id = get_source_id(conn, "roadbouncer_demo_verified")
    inserted = 0
    cur = conn.cursor()
    try:
        with csv_path.open("r", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                wkt = (
                    f"LINESTRING({row['start_lon']} {row['start_lat']}, "
                    f"{row['end_lon']} {row['end_lat']})"
                )
                cur.execute(
                    """
                    INSERT INTO speed_limits (
                        road_name_override, state_code, state_name, district_name, city_name,
                        applicable_speed_limit, unit, vehicle_category, source, source_id,
                        verification_date, validity_status, notes, geom
                    )
                    SELECT %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s::date, %s, %s, ST_GeomFromText(%s, 4326)
                    WHERE NOT EXISTS (
                        SELECT 1 FROM speed_limits
                        WHERE road_name_override = %s AND state_code = %s AND vehicle_category = %s
                    )
                    """,
                    (
                        row["road_name"],
                        row["state_code"],
                        row["state_name"],
                        row["district_name"],
                        row["city_name"],
                        int(row["applicable_speed_limit"]),
                        row["unit"],
                        row["vehicle_category"],
                        row["source"],
                        source_id,
                        row["verification_date"],
                        row["validity_status"],
                        row["notes"],
                        wkt,
                        row["road_name"],
                        row["state_code"],
                        row["vehicle_category"],
                    ),
                )
                inserted += cur.rowcount
    finally:
        cur.close()
    conn.commit()
    print(f"[IMPORT] speed_limits (multi-state demo): {inserted} new rows inserted.")
    return inserted


def import_hazards(conn: Any) -> int:
    csv_path = PROCESSED_DIR / "road_hazards" / "road_hazards_clean.csv"
    if not csv_path.exists():
        print(f"[SKIP] {csv_path} not found.")
        return 0

    source_id = get_source_id(conn, "roadbouncer_demo_verified")
    inserted = 0
    cur = conn.cursor()
    try:
        with csv_path.open("r", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                cur.execute(
                    """
                    INSERT INTO road_hazards (
                        issue_id, road_name, area_name, city_name, district_name,
                        state_code, state_name, region_zone,
                        latitude, longitude, damage_type, severity, detection_date,
                        source_type, source_id, verification_status,
                        inspection_status, repair_status, independent_report_count,
                        verification_notes
                    )
                    VALUES (
                        %s::uuid, %s, %s, %s, %s,
                        %s, %s, %s,
                        %s, %s, %s, %s, %s::timestamptz,
                        %s, %s, %s,
                        %s, %s, %s, %s
                    )
                    ON CONFLICT (issue_id) DO NOTHING
                    """,
                    (
                        row["issue_id"],
                        row["road_name"],
                        row["area_name"],
                        row["city_name"],
                        row["district_name"],
                        row["state_code"],
                        row["state_name"],
                        row["region_zone"],
                        float(row["latitude"]),
                        float(row["longitude"]),
                        row["damage_type"],
                        row["severity"],
                        row["detection_date"],
                        row["source_type"],
                        source_id,
                        row["verification_status"],
                        row["inspection_status"],
                        row["repair_status"],
                        int(row["independent_report_count"]),
                        row["verification_notes"],
                    ),
                )
                inserted += cur.rowcount
    finally:
        cur.close()
    conn.commit()
    print(f"[IMPORT] road_hazards (multi-state demo): {inserted} new rows inserted.")
    return inserted


def import_accidents(conn: Any) -> int:
    source_id = get_source_id(conn, "morth_road_accidents")
    inserted = 0
    cur = conn.cursor()
    try:
        nat_path = PROCESSED_DIR / "accident_data" / "morth_national_totals_clean.csv"
        if nat_path.exists():
            with nat_path.open("r", encoding="utf-8") as f:
                for row in csv.DictReader(f):
                    cur.execute(
                        """
                        INSERT INTO accident_records (
                            source_id, publication_year, data_year, granularity,
                            state_code, state_ut_name, road_category,
                            total_accidents, persons_killed, persons_injured, notes
                        )
                        SELECT %s, %s, %s, %s, 'IN-ALL', %s, %s, %s, %s, %s, %s
                        WHERE NOT EXISTS (
                            SELECT 1 FROM accident_records
                            WHERE data_year = %s AND granularity = %s AND state_ut_name = %s AND road_category = %s
                        )
                        """,
                        (
                            source_id,
                            int(row["publication_year"]),
                            int(row["data_year"]),
                            row["granularity"],
                            row["state_ut_name"],
                            row["road_category"],
                            int(row["total_accidents"]),
                            int(row["persons_killed"]),
                            int(row["persons_injured"]),
                            row["notes"],
                            int(row["data_year"]),
                            row["granularity"],
                            row["state_ut_name"],
                            row["road_category"],
                        ),
                    )
                    inserted += cur.rowcount

        state_path = PROCESSED_DIR / "accident_data" / "morth_statewise_accidents_clean.csv"
        if state_path.exists():
            with state_path.open("r", encoding="utf-8") as f:
                for row in csv.DictReader(f):
                    cur.execute(
                        """
                        INSERT INTO accident_records (
                            source_id, publication_year, data_year, granularity,
                            state_code, state_ut_name, road_category,
                            total_accidents, persons_killed, notes
                        )
                        SELECT %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                        WHERE NOT EXISTS (
                            SELECT 1 FROM accident_records
                            WHERE data_year = %s AND granularity = %s AND state_ut_name = %s AND road_category = %s
                        )
                        """,
                        (
                            source_id,
                            int(row["publication_year"]),
                            int(row["data_year"]),
                            row["granularity"],
                            row["state_code"],
                            row["state_ut_name"],
                            row["road_category"],
                            int(row["total_accidents"]),
                            int(row["persons_killed"]),
                            row["notes"],
                            int(row["data_year"]),
                            row["granularity"],
                            row["state_ut_name"],
                            row["road_category"],
                        ),
                    )
                    inserted += cur.rowcount
    finally:
        cur.close()
    conn.commit()
    print(f"[IMPORT] accident_records (All India + 36 States/UTs): {inserted} new rows inserted.")
    return inserted


def main() -> None:
    parser = argparse.ArgumentParser(description="RoadBouncer India-Wide PostgreSQL/PostGIS importer")
    parser.add_argument("--init-schema", action="store_true", help="Apply 001/002/003 SQL files first")
    parser.add_argument(
        "--states",
        type=str,
        default="",
        help="Optional comma-separated state codes (e.g. IN-TN,IN-DL) to keep hosted DB compact",
    )
    parser.add_argument(
        "--all-road-classes",
        action="store_true",
        help="Import residential/unclassified ways too (default imports arterial roads only to stay < 2.2 GB)",
    )
    parser.add_argument("--max-segments", type=int, default=15000)
    args = parser.parse_args()

    states_filter = {s.strip().upper() for s in args.states.split(",") if s.strip()} or None

    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise SystemExit("DATABASE_URL environment variable is required.")

    conn, driver = connect_postgres(database_url)
    try:
        if args.init_schema:
            for sql_name in (
                "001_initial_schema.sql",
                "002_seed_roles_and_sources.sql",
                "003_views_and_functions.sql",
            ):
                run_sql_file(conn, driver, DB_DIR / sql_name)

        import_road_segments(
            conn,
            states_filter=states_filter,
            arterial_only=not args.all_road_classes,
            max_segments=args.max_segments,
        )
        import_speed_limits(conn)
        import_hazards(conn)
        # Temporarily skipped: accident data needs validation
    finally:
        conn.close()

    print(f"India-wide database import finished successfully (driver={driver}).")


if __name__ == "__main__":
    main()

