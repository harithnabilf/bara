"""Shared helpers for the BARA data pipeline.

Grid: 0.1 degree cells over the ASEAN region. Sensors: T = Terra MODIS, A = Aqua MODIS,
S = Suomi NPP VIIRS, J = NOAA-20 VIIRS.

Code written with AI assistance (Claude); see README "AI use".
"""
import datetime as dt
import time

import polars as pl
import requests

BASE = "https://firms.modaps.eosdis.nasa.gov"
COUNTRIES = ["Brunei_Darussalam", "Cambodia", "Indonesia", "Lao_PDR", "Malaysia", "Myanmar",
             "Philippines", "Singapore", "Thailand", "Timor-Leste", "Vietnam"]
BBOX = "92,-11.5,141.5,29"
LON0, LAT0, RES, NX, NY = 92.0, -11.5, 0.1, 495, 405
EPOCH = dt.date(2000, 1, 1)
SAT = {"Terra": "T", "Aqua": "A", "N": "S", "N20": "J", "1": "J", "J1": "J"}


def download(url, path, ok_prefix=None, tries=8):
    """Stream a file to disk; retry on errors and on stalled connections."""
    err = ""
    for attempt in range(tries):
        try:
            with requests.get(url, timeout=(20, 45), stream=True) as r:
                if r.status_code == 404:
                    return "404"
                r.raise_for_status()
                first = True
                with open(path + ".part", "wb") as f:
                    for chunk in r.iter_content(1 << 18):
                        if first and ok_prefix and not chunk.lstrip().startswith(ok_prefix):
                            raise RuntimeError("unexpected body: %r" % chunk[:80])
                        first = False
                        f.write(chunk)
            import os
            os.replace(path + ".part", path)
            return "ok"
        except Exception as e:  # noqa: BLE001
            err = str(e)[:150]
            time.sleep(2 + 3 * attempt)
    return "FAIL " + err


def read(path):
    """Read one FIRMS CSV, apply the confidence filter, tag the sensor and the type flag."""
    df = pl.read_csv(path, infer_schema=False)
    if df.height == 0:
        return None
    cols = df.columns
    df = df.with_columns(
        pl.col("latitude").cast(pl.Float64), pl.col("longitude").cast(pl.Float64),
        pl.col("acq_date").str.to_date("%Y-%m-%d"),
        pl.col("satellite").replace_strict(SAT, default=None).alias("sensor"),
    ).filter(pl.col("sensor").is_not_null())
    if df.height == 0:
        return None
    if "MODIS" in df["instrument"][0]:
        df = df.filter(pl.col("confidence").cast(pl.Int32, strict=False) >= 30)
    else:
        df = df.filter(pl.col("confidence").str.to_lowercase().str.slice(0, 1) != "l")
    if "type" in cols:
        df = df.with_columns(pl.col("type").cast(pl.Int8, strict=False).fill_null(0))
    else:
        df = df.with_columns(pl.lit(-1, dtype=pl.Int8).alias("type"))  # -1 = unknown (near-real-time)
    return df.select("latitude", "longitude", "acq_date", "sensor", "type")


def add_day(df):
    return df.with_columns((pl.col("acq_date") - EPOCH).dt.total_days().cast(pl.Int32).alias("day"))


def to_counts(df):
    """Detections -> count per (sensor, cell, day)."""
    df = add_day(df).with_columns(
        ((pl.col("longitude") - LON0) / RES).floor().cast(pl.Int32).alias("ix"),
        ((pl.col("latitude") - LAT0) / RES).floor().cast(pl.Int32).alias("iy"),
    ).filter((pl.col("ix") >= 0) & (pl.col("ix") < NX) & (pl.col("iy") >= 0) & (pl.col("iy") < NY))
    return (df.with_columns((pl.col("iy") * NX + pl.col("ix")).alias("cell"))
              .group_by("sensor", "cell", "day").agg(pl.len().cast(pl.Int64).alias("n")))


def static_key(df):
    """0.01 degree bin key used for the static hot-source mask."""
    return df.with_columns(
        (pl.col("latitude") * 100).round().cast(pl.Int32).alias("la"),
        (pl.col("longitude") * 100).round().cast(pl.Int32).alias("lo"))
