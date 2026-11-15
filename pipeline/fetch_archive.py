"""Fetch one product-year of the NASA FIRMS country archive and reduce it to daily grid counts.

Usage:  python fetch_archive.py <modis|viirs-snpp|viirs-jpss1> <year> <ALL|REST|Country_Name> <out_dir>
        (REST = every country except Indonesia; splitting keeps each runner download small)

Outputs (in out_dir):
  counts_<product>_<year>.parquet   sensor, cell, day, n   (presumed vegetation fires only)
  static_<product>_<year>.parquet   la, lo, k              (0.01 degree bins of type 1/2/3 sources)
  stats_<product>_<year>.json

Code written with AI assistance (Claude); see README "AI use".
"""
import concurrent.futures as cf
import json
import os
import sys
import tempfile

import polars as pl

from common import BASE, COUNTRIES, download, read, static_key, to_counts

prod, year, which, out = sys.argv[1], int(sys.argv[2]), sys.argv[3], sys.argv[4]
WANT = COUNTRIES if which == "ALL" else [c for c in COUNTRIES if c != "Indonesia"] if which == "REST" else [which]
os.makedirs(out, exist_ok=True)
tmp = tempfile.mkdtemp()


def get(c):
    name = "%s_%d_%s.csv" % (prod, year, c)
    path = os.path.join(tmp, name)
    return c, path, download("%s/data/country/%s/%d/%s" % (BASE, prod, year, name), path)


with cf.ThreadPoolExecutor(6) as ex:
    results = list(ex.map(get, WANT))

counts, statics = [], []
stats = {"product": prod, "year": year, "countries": which, "files_ok": 0, "files_404": 0, "fails": [],
         "vegetation_fire_detections": 0, "static_or_offshore_dropped": 0}
for c, path, res in results:
    if res == "404":
        stats["files_404"] += 1
        continue
    if res != "ok":
        stats["fails"].append([c, res])
        continue
    stats["files_ok"] += 1
    df = read(path)
    if df is None:
        continue
    st = df.filter(pl.col("type") > 0)
    stats["static_or_offshore_dropped"] += st.height
    if st.height:
        statics.append(static_key(st).group_by("la", "lo").agg(pl.len().cast(pl.Int64).alias("k")))
    df = df.filter(pl.col("type") == 0)
    stats["vegetation_fire_detections"] += df.height
    counts.append(to_counts(df))

tag = "%s_%d_%s" % (prod, year, which)
if counts:
    (pl.concat(counts).group_by("sensor", "cell", "day").agg(pl.col("n").sum())
       .write_parquet(os.path.join(out, "counts_%s.parquet" % tag)))
if statics:
    (pl.concat(statics).group_by("la", "lo").agg(pl.col("k").sum())
       .write_parquet(os.path.join(out, "static_%s.parquet" % tag)))
json.dump(stats, open(os.path.join(out, "stats_%s.json" % tag), "w"))
print(stats)
if stats["fails"]:
    sys.exit("download failures: %s" % stats["fails"])
