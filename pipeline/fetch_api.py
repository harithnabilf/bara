"""Fetch a date range from the NASA FIRMS area API (needs a free MAP_KEY) and reduce it.

The API returns a bounding box, so rows are clipped to the 11 ASEAN countries with
Natural Earth polygons to match the country archive.

Usage:  FIRMS_MAP_KEY=... python fetch_api.py <SOURCE> <first_day> <last_day> <out_dir>
  e.g.  python fetch_api.py VIIRS_NOAA20_NRT 2026-08-01 2026-11-15 out

Outputs (in out_dir):
  counts_<SOURCE>_<first_day>.parquet   sensor, cell, day, n          rows with type == 0 (standard product)
  nrt_<SOURCE>_<first_day>.parquet      sensor, la, lo, acq_date, n   near-real-time rows (no type flag yet),
                                        kept at 0.01 degree so the static-source mask can be applied at merge
  stats_<SOURCE>_<first_day>.json

Code written with AI assistance (Claude); see README "AI use".
"""
import concurrent.futures as cf
import datetime as dt
import json
import os
import sys
import tempfile

import polars as pl
import shapely
from shapely.geometry import shape
from shapely.ops import unary_union

from common import BASE, BBOX, download, read, static_key, to_counts

src, d0, d1, out = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
key = os.environ["FIRMS_MAP_KEY"]
os.makedirs(out, exist_ok=True)
tmp = tempfile.mkdtemp()
HERE = os.path.dirname(os.path.abspath(__file__))

gj = json.load(open(os.path.join(HERE, "geo", "asean_admin0.geojson"), encoding="utf-8"))
region = unary_union([shape(f["geometry"]).buffer(0) for f in gj["features"]])
shapely.prepare(region)

jobs = []
a, b = dt.date.fromisoformat(d0), dt.date.fromisoformat(d1)
while a <= b:
    n = min(5, (b - a).days + 1)
    jobs.append((a.isoformat(), n))
    a += dt.timedelta(days=n)


def get(job):
    day, n = job
    path = os.path.join(tmp, "%s_%s.csv" % (src, day))
    url = "%s/api/area/csv/%s/%s/%s/%d/%s" % (BASE, key, src, BBOX, n, day)
    return day, path, download(url, path, ok_prefix=b"latitude")


with cf.ThreadPoolExecutor(4) as ex:
    results = list(ex.map(get, jobs))

stats = {"source": src, "first": d0, "last": d1, "requests": len(jobs), "fails": [],
         "rows_in_bbox": 0, "in_countries": 0, "standard_kept": 0, "nrt_kept": 0}
counts, nrts = [], []
for day, path, res in results:
    if res != "ok":
        stats["fails"].append([day, res.replace(key, "***")])
        continue
    df = read(path)
    if df is None:
        continue
    stats["rows_in_bbox"] += df.height
    inside = shapely.contains_xy(region, df["longitude"].to_numpy(), df["latitude"].to_numpy())
    df = df.filter(pl.Series(inside))
    stats["in_countries"] += df.height
    sp = df.filter(pl.col("type") == 0)
    if sp.height:
        stats["standard_kept"] += sp.height
        counts.append(to_counts(sp))
    nrt = df.filter(pl.col("type") == -1)
    if nrt.height:
        stats["nrt_kept"] += nrt.height
        nrts.append(static_key(nrt).group_by("sensor", "la", "lo", "acq_date").agg(pl.len().cast(pl.Int64).alias("n")))

tag = "%s_%s" % (src, d0)
if counts:
    (pl.concat(counts).group_by("sensor", "cell", "day").agg(pl.col("n").sum())
       .write_parquet(os.path.join(out, "counts_%s.parquet" % tag)))
if nrts:
    pl.concat(nrts).write_parquet(os.path.join(out, "nrt_%s.parquet" % tag))
json.dump(stats, open(os.path.join(out, "stats_%s.json" % tag), "w"))
print(stats)
if stats["fails"]:
    sys.exit("download failures: %d" % len(stats["fails"]))
