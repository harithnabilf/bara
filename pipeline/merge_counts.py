"""Merge the per-chunk outputs of fetch_archive.py / fetch_api.py into one daily count table.

Near-real-time rows have no `type` flag, so they are screened here with a static hot-source
mask: 0.01 degree bins where the standard product flagged a volcano, other static land source
or offshore source (type 1/2/3) at least twice.

Usage:  python merge_counts.py <in_dir> <out_dir>
Outputs: daily_counts.parquet (sensor, cell, day, n), ingest_stats.json

Code written with AI assistance (Claude); see README "AI use".
"""
import datetime as dt
import glob
import json
import os
import sys

import polars as pl

from common import EPOCH, LAT0, LON0, NX, NY, RES

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)


def find(pattern):
    return sorted(glob.glob(os.path.join(src, "**", pattern), recursive=True))


counts = [pl.read_parquet(f) for f in find("counts_*.parquet")]
statics = [pl.read_parquet(f) for f in find("static_*.parquet")]
static = (pl.concat(statics).group_by("la", "lo").agg(pl.col("k").sum())
          .filter(pl.col("k") >= 2).select("la", "lo")) if statics else None

nrt_stats = {"rows": 0, "static_dropped": 0}
for f in find("nrt_*.parquet"):
    df = pl.read_parquet(f)
    nrt_stats["rows"] += int(df["n"].sum())
    if static is not None:
        kept = df.join(static, on=["la", "lo"], how="anti")
        nrt_stats["static_dropped"] += int(df["n"].sum() - kept["n"].sum())
        df = kept
    df = df.with_columns(
        ((pl.col("lo") / 100.0 - LON0) / RES).floor().cast(pl.Int32).alias("ix"),
        ((pl.col("la") / 100.0 - LAT0) / RES).floor().cast(pl.Int32).alias("iy"),
        (pl.col("acq_date") - EPOCH).dt.total_days().cast(pl.Int32).alias("day"),
    ).filter((pl.col("ix") >= 0) & (pl.col("ix") < NX) & (pl.col("iy") >= 0) & (pl.col("iy") < NY))
    counts.append(df.with_columns((pl.col("iy") * NX + pl.col("ix")).alias("cell"))
                    .group_by("sensor", "cell", "day").agg(pl.col("n").sum()))

allc = pl.concat(counts).group_by("sensor", "cell", "day").agg(pl.col("n").sum()).sort("sensor", "day", "cell")
allc.write_parquet(os.path.join(out, "daily_counts.parquet"), compression="zstd")

chunks = [json.load(open(f)) for f in find("stats_*.json")]
by = allc.group_by("sensor").agg(pl.col("n").sum(), pl.len().alias("cell_days"),
                                 pl.col("day").min().alias("d0"), pl.col("day").max().alias("d1")).sort("sensor")
stats = {
    "grid": {"lon0": LON0, "lat0": LAT0, "res": RES, "nx": NX, "ny": NY},
    "by_sensor": {r["sensor"]: {"detections": int(r["n"]), "cell_days": int(r["cell_days"]),
                                "first": str(EPOCH + dt.timedelta(days=int(r["d0"]))),
                                "last": str(EPOCH + dt.timedelta(days=int(r["d1"])))} for r in by.to_dicts()},
    "static_bins": 0 if static is None else static.height,
    "nrt": nrt_stats,
    "archive_static_or_offshore_dropped": sum(c.get("static_or_offshore_dropped", 0) for c in chunks),
    "chunks": len(chunks),
    "chunk_failures": [c for c in chunks if c.get("fails")],
}
json.dump(stats, open(os.path.join(out, "ingest_stats.json"), "w"), indent=1)
print(json.dumps({k: v for k, v in stats.items() if k != "chunk_failures"}, indent=1))
print("chunks with failures:", len(stats["chunk_failures"]))
