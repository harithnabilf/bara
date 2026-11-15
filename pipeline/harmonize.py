"""Harmonize MODIS and VIIRS hotspot counts into one VIIRS-equivalent record, validate it, export it.

Idea
----
VIIRS on Suomi NPP (375 m) is the reference unit: it is the more sensitive sensor and its
twin on NOAA-20 carries the record forward. For every day the harmonizer uses the best
sensor set that actually delivered data:

    S-NPP VIIRS present            -> its own count                      (2012-01-20 .. 2026-11-02)
    else NOAA-20 VIIRS present     -> gamma * NOAA-20 count              (S-NPP outages, and after it retired)
    else Terra + Aqua MODIS        -> alpha_TA(cell) * (Terra + Aqua)    (2002-07 .. 2012-01)
    else Terra only                -> alpha_T(cell)  * Terra             (2000-11 .. 2002-07, Aqua outages)
    else Aqua only                 -> alpha_A(cell)  * Aqua              (Terra outages)

alpha is not one number. Small farm burns are missed by MODIS far more often than big forest
or peat fires, so alpha is learned per place: a ratio of sums (all VIIRS detections over all
MODIS detections) across the years when both flew (2012-2021), pooled over nested
neighbourhoods (0.1 -> 0.5 -> 2.5 degree -> region) with empirical-Bayes shrinkage so that
data-poor cells borrow strength from their surroundings.

Four candidate models are scored and the simplest one that wins is used:
  raw       MODIS count as is (what a naive splice does)
  global    one regional factor
  local     local factor                                                     <- used
  local_bg  local factor on co-detected activity plus a climatological background for
            cell-months where MODIS saw nothing (tested, not better, not used)

Validation
  1. Leave-one-year-out over 2012-2021: factors are learned without the test year, MODIS is
     converted, and the result is compared with what VIIRS really saw that year.
  2. Forward test: factors frozen on 2012-2021 are applied to 2022-2025, years they never saw.

Usage:  python harmonize.py <work_dir> <site_data_dir>     (env BARA_LAST_DAY=YYYY-MM-DD optional)
Code written with AI assistance (Claude); see README "AI use".
"""
import datetime as dt
import gzip
import json
import os
import sys

import numpy as np
import polars as pl
import shapely
from shapely.geometry import shape

WORK, OUT = sys.argv[1], sys.argv[2]
for sub in ("", "m", "d"):
    os.makedirs(os.path.join(OUT, sub), exist_ok=True)

LON0, LAT0, RES, NX, NY = 92.0, -11.5, 0.1, 495, 405
NCELL = NX * NY
EPOCH = dt.date(2000, 1, 1)
TRAIN_Y0, TRAIN_Y1 = 2012, 2021
VIIRS_START = (dt.date(2012, 1, 20) - EPOCH).days
TAU = 30.0                                   # shrinkage strength, in MODIS detections
HS = 2                                       # harmonized values are stored as round(h * 2) in uint16
UNITS = ("region", "2.5deg", "0.5deg")

# ----------------------------------------------------------------------------- load
raw = pl.read_parquet(os.path.join(WORK, "daily_counts.parquet"))
if os.environ.get("BARA_LAST_DAY"):
    raw = raw.filter(pl.col("day") <= (dt.date.fromisoformat(os.environ["BARA_LAST_DAY"]) - EPOCH).days)
D1 = int(raw["day"].max())
NDAY = D1 + 1
dates = [EPOCH + dt.timedelta(days=i) for i in range(NDAY)]
year_of_day = np.array([d.year for d in dates])
month_of_day = np.array([d.month for d in dates])
dom_of_day = np.array([d.day for d in dates])
doy_of_day = np.array([d.timetuple().tm_yday for d in dates])
ym_of_day = (year_of_day - 2000) * 12 + (month_of_day - 1)        # month index since Jan 2000
NYM = int(ym_of_day.max()) + 1
LAST = dates[D1]
print("record: %s .. %s" % (dates[int(raw['day'].min())], LAST))

raw = raw.join(pl.DataFrame({"day": np.arange(NDAY, dtype=np.int32), "ym": ym_of_day.astype(np.int32)}), on="day")

tot = {}
for s in "TASJ":
    t = np.zeros(NDAY)
    sub = raw.filter(pl.col("sensor") == s).group_by("day").agg(pl.col("n").sum())
    t[sub["day"].to_numpy()] = sub["n"].to_numpy()
    tot[s] = t


def available(s, min_frac=0.02, win=45):
    """A sensor 'delivered' on a day if it reports at least 2% of its own running median."""
    t = tot[s]
    ok = t > 0
    idx = np.flatnonzero(ok)
    if idx.size == 0:
        return ok
    med = np.zeros(NDAY)
    for i in range(idx[0], NDAY):
        seg = t[max(0, i - win):min(NDAY, i + win + 1)]
        seg = seg[seg > 0]
        med[i] = np.median(seg) if seg.size else 0
    return ok & (t >= min_frac * med)


avail = {s: available(s) for s in "TASJ"}
avail["S"][:VIIRS_START] = False
config = np.full(NDAY, "none", dtype=object)
config[avail["A"]] = "A"
config[avail["T"]] = "T"
config[avail["T"] & avail["A"]] = "TA"
config[avail["J"]] = "J"
config[avail["S"]] = "S"
days_per_source = {c: int((config == c).sum()) for c in ("S", "J", "TA", "T", "A", "none")}
print("days per harmonizer source:", days_per_source)


def wide_monthly(day_mask):
    """Monthly counts per cell, one column per sensor, restricted to the days in day_mask."""
    keep = pl.DataFrame({"day": np.flatnonzero(day_mask).astype(np.int32)})
    w = (raw.join(keep, on="day", how="inner").group_by("cell", "ym", "sensor").agg(pl.col("n").sum())
            .pivot(on="sensor", index=["cell", "ym"], values="n").fill_null(0))
    for s in "TASJ":
        if s not in w.columns:
            w = w.with_columns(pl.lit(0, dtype=pl.Int64).alias(s))
    return w.with_columns(((pl.col("ym") // 12) + 2000).alias("year"), ((pl.col("ym") % 12) + 1).alias("moy"))


def with_m(w, cfg):
    return w.with_columns({"TA": pl.col("T") + pl.col("A"), "T": pl.col("T"), "A": pl.col("A")}[cfg].alias("M"))


CFG_DAYS = {"TA": avail["T"] & avail["A"], "T": avail["T"], "A": avail["A"]}
train_days = avail["S"] & (year_of_day >= TRAIN_Y0) & (year_of_day <= TRAIN_Y1)
W = {cfg: with_m(wide_monthly(train_days & CFG_DAYS[cfg]), cfg) for cfg in CFG_DAYS}
print("training cell-months (Terra+Aqua):", W["TA"].height)

cx = np.arange(NCELL) % NX
cy = np.arange(NCELL) // NX
B05 = (cy // 5) * 1000 + (cx // 5)           # 0.5 degree block id
B25 = (cy // 25) * 1000 + (cx // 25)         # 2.5 degree block id
BLOCK = {"region": np.zeros(NCELL, dtype=np.int64), "2.5deg": B25, "0.5deg": B05}


def block_sum(values, block):
    u, inv = np.unique(block, return_inverse=True)
    return np.bincount(inv, weights=values, minlength=u.size)[inv]


def pooled_ratio(num, den, tau):
    """Ratio of sums per cell, shrunk towards 0.5 degree, 2.5 degree and regional ratios."""
    r = num.sum() / max(den.sum(), 1.0)
    r25 = (block_sum(num, B25) + tau * r) / (block_sum(den, B25) + tau)
    r05 = (block_sum(num, B05) + tau * r25) / (block_sum(den, B05) + tau)
    return (num + tau * r05) / (den + tau), r


def fit(w, exclude_year=None, tau=TAU, mode="local"):
    """Learn alpha per cell (and, for local_bg only, a background beta per cell and calendar month)."""
    if exclude_year is not None:
        w = w.filter(pl.col("year") != exclude_year)
    cell = w["cell"].to_numpy()
    M = w["M"].to_numpy().astype(float)
    S = w["S"].to_numpy().astype(float)
    m_c = np.bincount(cell, weights=M, minlength=NCELL)
    if mode == "global":
        r = S.sum() / max(M.sum(), 1.0)
        return np.full(NCELL, r), None, r
    if mode == "local":
        alpha, r = pooled_ratio(np.bincount(cell, weights=S, minlength=NCELL), m_c, tau)
        return alpha, None, r
    # local_bg: ratio on co-detected cell-months + mean VIIRS count where MODIS saw nothing
    moy = w["moy"].to_numpy()
    co = M > 0
    alpha, r = pooled_ratio(np.bincount(cell[co], weights=S[co], minlength=NCELL), m_c, tau)
    nyr = np.zeros(13)
    for y in np.unique(w["year"].to_numpy()):
        for m in range(1, 13):
            if not (y == 2012 and m == 1):
                nyr[m] += 1
    zero = ~co
    s_bg = np.bincount(cell[zero].astype(np.int64) * 13 + moy[zero], weights=S[zero], minlength=NCELL * 13).reshape(NCELL, 13)
    n_pos = np.bincount(cell[co].astype(np.int64) * 13 + moy[co], minlength=NCELL * 13).reshape(NCELL, 13)
    n_zero = np.maximum(nyr[None, :] - n_pos, 0)
    beta = np.zeros((NCELL, 13))
    for m in range(1, 13):
        num_b, den_b = block_sum(s_bg[:, m], B05), block_sum(n_zero[:, m], B05)
        prior = np.divide(num_b, den_b, out=np.zeros(NCELL), where=den_b > 0)
        beta[:, m] = (s_bg[:, m] + 3.0 * prior) / (n_zero[:, m] + 3.0)
    return alpha, beta, r


def score(obs, pred):
    obs, pred = np.asarray(obs, float), np.asarray(pred, float)
    out = {"n": int(obs.size), "bias_pct": float(100 * (pred.sum() - obs.sum()) / obs.sum()),
           "wape_pct": float(100 * np.abs(pred - obs).sum() / obs.sum())}
    if obs.size > 2 and obs.std() > 0 and pred.std() > 0:
        out["r"] = float(np.corrcoef(obs, pred)[0, 1])
    return out


def aggregate(test, pred, beta=None):
    """Sum observed VIIRS and predictions to (block, month) for each aggregation unit."""
    cell, ym = test["cell"].to_numpy(), test["ym"].to_numpy()
    obs = test["S"].to_numpy().astype(float)
    res = {}
    for u in UNITS:
        block = BLOCK[u]
        key = block[cell].astype(np.int64) * 1000 + ym
        if beta is not None:                        # background of cells with no row this month
            has = np.zeros((NCELL, 13), bool)
            has[cell, test["moy"].to_numpy()] = True
            ub, binv = np.unique(block, return_inverse=True)
            ek, ev = [], []
            for m_idx in np.unique(ym):
                moy = int(m_idx % 12) + 1
                ek.append(ub.astype(np.int64) * 1000 + int(m_idx))
                ev.append(np.bincount(binv, weights=np.where(has[:, moy], 0.0, beta[:, moy])))
            key = np.concatenate([key] + ek)
            o_in = np.concatenate([obs] + [np.zeros(k.size) for k in ek])
            p_in = np.concatenate([pred] + ev)
        else:
            o_in, p_in = obs, pred
        uk, inv = np.unique(key, return_inverse=True)
        o, p = np.bincount(inv, weights=o_in), np.bincount(inv, weights=p_in)
        keep = (o > 0) | (p > 0)
        res[u] = (o[keep], p[keep])
    return res


def predict(test, alpha, beta, mode):
    M = test["M"].to_numpy().astype(float)
    if mode == "raw":
        return M
    pred = alpha[test["cell"].to_numpy()] * M
    if beta is not None:
        pred = np.where(M > 0, pred, beta[test["cell"].to_numpy(), test["moy"].to_numpy()])
    return pred


def loyo(cfg, mode, tau=TAU):
    w = W[cfg]
    pairs = {u: ([], []) for u in UNITS}
    yearly = []
    for y in range(TRAIN_Y0, TRAIN_Y1 + 1):
        alpha, beta, _ = (None, None, None) if mode == "raw" else fit(w, exclude_year=y, tau=tau, mode=mode)
        test = w.filter(pl.col("year") == y)
        agg = aggregate(test, predict(test, alpha, beta, mode), beta)
        for u in UNITS:
            pairs[u][0].append(agg[u][0])
            pairs[u][1].append(agg[u][1])
        yearly.append({"year": y, "obs": float(agg["region"][0].sum()), "pred": float(agg["region"][1].sum())})
    out = {"yearly": yearly, "_pairs": {}}
    for u in UNITS:
        o, p = np.concatenate(pairs[u][0]), np.concatenate(pairs[u][1])
        out[u] = score(o, p)
        out["_pairs"][u] = (o, p)
    return out


def line(tag, e):
    return "%-13s region: bias %+6.1f%% err %5.1f%% r %.3f | 2.5deg: err %5.1f%% r %.3f | 0.5deg: err %5.1f%% r %.3f" % (
        tag, e["region"]["bias_pct"], e["region"]["wape_pct"], e["region"].get("r", float("nan")),
        e["2.5deg"]["wape_pct"], e["2.5deg"].get("r", float("nan")), e["0.5deg"]["wape_pct"], e["0.5deg"].get("r", float("nan")))


print("\n=== leave-one-year-out validation, %d-%d ===" % (TRAIN_Y0, TRAIN_Y1))
MODELS = [("raw", "Raw MODIS count, no harmonization"), ("global", "One regional factor"),
          ("local", "Local factor (used by BARA)"), ("local_bg", "Local factor + background term")]
validation = {"train_years": [TRAIN_Y0, TRAIN_Y1], "tau": TAU, "chosen": "local", "configs": {}, "uncertainty": {}}
held = {}
for cfg in ("TA", "T", "A"):
    validation["configs"][cfg] = {}
    for mode, label in MODELS:
        r = loyo(cfg, mode)
        if mode == "local":
            held[cfg] = r["_pairs"]
        validation["configs"][cfg][mode] = {"label": label, "yearly": r["yearly"], **{u: r[u] for u in UNITS}}
        print(line(cfg + " " + mode, r))

validation["tau_sensitivity"] = []
for tau in (5, 30, 100, 300):
    r = loyo("TA", "local", tau=tau)
    validation["tau_sensitivity"].append({"tau": tau, "err_0.5deg": r["0.5deg"]["wape_pct"], "err_2.5deg": r["2.5deg"]["wape_pct"]})
print("tau sensitivity:", [(t["tau"], round(t["err_0.5deg"], 1), round(t["err_2.5deg"], 1)) for t in validation["tau_sensitivity"]])

# uncertainty: spread of observed / predicted by predicted size, from held-out block-months
for cfg in ("TA", "T"):
    o = np.concatenate([held[cfg][u][0] for u in UNITS])
    p = np.concatenate([held[cfg][u][1] for u in UNITS])
    bands = []
    edges = [3, 10, 30, 100, 300, 1000, 3000, 10000, 30000, 1e12]
    for lo, hi in zip(edges[:-1], edges[1:]):
        sel = (p >= lo) & (p < hi)
        if sel.sum() >= 25:
            q = np.quantile(o[sel] / p[sel], [0.1, 0.5, 0.9])
            bands.append({"from": lo, "n": int(sel.sum()), "p10": float(q[0]), "p50": float(q[1]), "p90": float(q[2])})
    validation["uncertainty"][cfg] = bands
    print("uncertainty %s (pred size: obs/pred p10..p90):" % cfg, [(b["from"], round(b["p10"], 2), round(b["p90"], 2)) for b in bands])

o, p = held["TA"]["2.5deg"]
take = np.random.default_rng(7).choice(o.size, size=min(1400, o.size), replace=False)
validation["scatter"] = {"unit": "2.5 degree block-months, held-out years", "obs": [int(v) for v in o[take]],
                         "pred": [round(float(v), 1) for v in p[take]]}

# ------------------------------------------------------------------ final factors
FINAL = {cfg: fit(W[cfg], mode="local") for cfg in W}
factors = {}
for cfg in FINAL:
    active = np.bincount(W[cfg]["cell"].to_numpy(), minlength=NCELL) > 0
    q = np.quantile(FINAL[cfg][0][active], [0.1, 0.5, 0.9])
    factors[cfg] = {"region": float(FINAL[cfg][2]), "cell_p10_p50_p90": [float(x) for x in q]}
    print("alpha_%s: region %.2f, cells p10/p50/p90 = %.2f / %.2f / %.2f" % (cfg, FINAL[cfg][2], *q))

# forward test on years the factors never saw
print("\n=== forward test: factors frozen on %d-%d ===" % (TRAIN_Y0, TRAIN_Y1))
fwd_years = [y for y in range(TRAIN_Y1 + 1, int(year_of_day.max()) + 1)
             if (avail["S"] & CFG_DAYS["TA"] & (year_of_day == y)).sum() >= 300]
if fwd_years:
    wf = with_m(wide_monthly(avail["S"] & CFG_DAYS["TA"] & np.isin(year_of_day, fwd_years)), "TA")
    fwd = {"years": fwd_years, "yearly": []}
    for mode in ("raw", "global", "local"):
        a = None if mode == "raw" else fit(W["TA"], mode=mode)[0]
        agg = aggregate(wf, predict(wf, a, None, mode))
        fwd[mode] = {u: score(*agg[u]) for u in UNITS}
        print(line("fwd " + mode, fwd[mode]))
    for y in fwd_years:
        t = wf.filter(pl.col("year") == y)
        fwd["yearly"].append({"year": y, "obs": float(t["S"].sum()),
                              "pred": float(predict(t, FINAL["TA"][0], None, "local").sum())})
    validation["forward"] = fwd

# NOAA-20 -> S-NPP
both = avail["S"] & avail["J"]
gamma = float(tot["S"][both].sum() / tot["J"][both].sum())
wj = wide_monthly(both)
kj = B25[wj["cell"].to_numpy()].astype(np.int64) * 1000 + wj["ym"].to_numpy()
_, inv = np.unique(kj, return_inverse=True)
sj = score(np.bincount(inv, weights=wj["S"].to_numpy().astype(float)),
           gamma * np.bincount(inv, weights=wj["J"].to_numpy().astype(float)))
validation["noaa20"] = {"gamma": gamma, "days": int(both.sum()), "block_month_2.5deg": sj}
print("gamma (S-NPP / NOAA-20) = %.3f over %d days; 2.5deg block-months err %.1f%% r %.3f" % (gamma, both.sum(), sj["wape_pct"], sj["r"]))

# sensor ratio through time (orbit drift check)
ratio_by_year = []
for y in range(2012, int(year_of_day.max()) + 1):
    dm = avail["S"] & CFG_DAYS["TA"] & (year_of_day == y)
    if dm.sum() >= 60:
        ratio_by_year.append({"year": y, "viirs_per_modis": float(tot["S"][dm].sum() / (tot["T"][dm].sum() + tot["A"][dm].sum())),
                              "days": int(dm.sum())})
validation["ratio_by_year"] = ratio_by_year
print("VIIRS per MODIS detection by year:", [(d["year"], round(d["viirs_per_modis"], 2)) for d in ratio_by_year])

# ------------------------------------------------------------------ harmonized record
print("\nbuilding harmonized record ...")
wide_d = raw.pivot(on="sensor", index=["cell", "day", "ym"], values="n").fill_null(0)
for s in "TASJ":
    if s not in wide_d.columns:
        wide_d = wide_d.with_columns(pl.lit(0, dtype=pl.Int64).alias(s))
cell_d, day_d = wide_d["cell"].to_numpy(), wide_d["day"].to_numpy()
cfg_d = config[day_d]
T, A, S, J = (wide_d[c].to_numpy().astype(float) for c in "TASJ")
h = np.zeros(wide_d.height)
h[cfg_d == "S"] = S[cfg_d == "S"]
h[cfg_d == "J"] = gamma * J[cfg_d == "J"]
for cfg, vals in (("TA", T + A), ("T", T), ("A", A)):
    sel = cfg_d == cfg
    h[sel] = FINAL[cfg][0][cell_d[sel]] * vals[sel]
wide_d = wide_d.with_columns(pl.Series("h", h), (pl.col("T") + pl.col("A")).alias("M"), pl.col("S").alias("V"),
                             pl.Series("year", year_of_day[day_d].astype(np.int32)),
                             pl.Series("doy", doy_of_day[day_d].astype(np.int32)))
mon = (wide_d.group_by("cell", "ym").agg(pl.col("h").sum(), pl.col("M").sum(), pl.col("V").sum())
             .filter((pl.col("h") > 0) | (pl.col("M") > 0) | (pl.col("V") > 0)).sort("ym", "cell"))
print("monthly rows: %d, max h per cell-month %.0f" % (mon.height, mon["h"].max()))

yr = (mon.with_columns((pl.col("ym") // 12 + 2000).alias("year")).group_by("year")
         .agg(pl.col("h").sum(), pl.col("M").sum(), pl.col("V").sum()).sort("year"))
annual = [{"year": int(r["year"]), "harmonized": round(float(r["h"])), "modis": int(r["M"]), "viirs": int(r["V"])}
          for r in yr.to_dicts()]
print("annual (year, modis, viirs, harmonized):", [(a["year"], a["modis"], a["viirs"], a["harmonized"]) for a in annual])


# ------------------------------------------------------------------ export
def q16(x, scale=1):
    x = np.round(np.asarray(x, float) * scale)
    if x.size and x.max() > 65535:
        print("  note: %d values clipped at 65535" % int((x > 65535).sum()))
    return np.minimum(x, 65535).astype(np.uint16)


def write_table(path, group, ngroup, cell, cols16):
    """[uint32 n][uint32 start[ngroup+1]][uint32 cell delta[n]] then uint16 columns. Rows sorted by group, cell."""
    n = cell.size
    start = np.searchsorted(group, np.arange(ngroup + 1)).astype(np.uint32)
    delta = cell.astype(np.int64).copy()
    delta[1:] -= cell[:-1]
    delta[start[:-1][start[:-1] < n]] = cell[start[:-1][start[:-1] < n]]      # first row of each group is absolute
    blob = np.array([n], dtype=np.uint32).tobytes() + start.tobytes() + delta.astype(np.uint32).tobytes()
    for c in cols16:
        blob += c.tobytes()
    with gzip.open(path, "wb", compresslevel=9) as f:
        f.write(blob)
    return os.path.getsize(path)


years = list(range(2000, LAST.year + 1))
size_m = size_d = 0
year_meta = []
for y in years:
    my = mon.filter((pl.col("ym") >= (y - 2000) * 12) & (pl.col("ym") < (y - 1999) * 12))
    g = (my["ym"].to_numpy() - (y - 2000) * 12).astype(np.int64)
    sm = write_table(os.path.join(OUT, "m", "%d.bin.gz" % y), g, 12, my["cell"].to_numpy(),
                     [q16(my["h"].to_numpy(), HS), q16(my["M"].to_numpy()), q16(my["V"].to_numpy())])
    dy = wide_d.filter(pl.col("year") == y).sort("doy", "cell")
    sd = write_table(os.path.join(OUT, "d", "%d.bin.gz" % y), dy["doy"].to_numpy().astype(np.int64) - 1, 366,
                     dy["cell"].to_numpy(), [q16(dy["h"].to_numpy(), HS), q16(dy["M"].to_numpy()), q16(dy["V"].to_numpy())])
    size_m += sm
    size_d += sd
    year_meta.append({"year": y, "rows": my.height, "daily_rows": dy.height})
print("monthly files: %.1f MB total; daily files: %.1f MB total" % (size_m / 1e6, size_d / 1e6))

# month-to-date table: the same day window of the latest (partial) month, for every year
import calendar
mtd = None
if LAST.day < calendar.monthrange(LAST.year, LAST.month)[1]:
    sel_days = np.flatnonzero((month_of_day == LAST.month) & (dom_of_day <= LAST.day)).astype(np.int32)
    w = (wide_d.join(pl.DataFrame({"day": sel_days}), on="day", how="inner")
               .group_by("year", "cell").agg(pl.col("h").sum()).sort("year", "cell"))
    write_table(os.path.join(OUT, "mtd.bin.gz"), w["year"].to_numpy().astype(np.int64) - 2000, len(years),
                w["cell"].to_numpy(), [q16(w["h"].to_numpy(), HS)])
    mtd = {"month": LAST.month, "through_day": LAST.day}
elif os.path.exists(os.path.join(OUT, "mtd.bin.gz")):
    os.remove(os.path.join(OUT, "mtd.bin.gz"))

# which province / country each cell centre falls in (for instant region presets)
reg = json.load(open(os.path.join(OUT, "regions.json"), encoding="utf-8"))
lon_c = LON0 + (cx + 0.5) * RES
lat_c = LAT0 + (cy + 0.5) * RES
a1 = np.zeros(NCELL, dtype=np.uint16)
a0 = np.zeros(NCELL, dtype=np.uint8)
i0 = i1 = 0
for f in reg["features"]:
    g = shape(f["geometry"]).buffer(0)
    x0, y0, x1, y1 = g.bounds
    cand = np.flatnonzero((lon_c >= x0) & (lon_c <= x1) & (lat_c >= y0) & (lat_c <= y1))
    inside = cand[shapely.contains_xy(g, lon_c[cand], lat_c[cand])]
    if f["properties"]["level"] == 0:
        i0 += 1
        a0[inside] = i0
    else:
        i1 += 1
        a1[inside] = i1
with gzip.open(os.path.join(OUT, "cellregion.bin.gz"), "wb", compresslevel=9) as f:
    f.write(a1.tobytes() + a0.tobytes())

# local factor map for the evidence panel
ever = np.zeros(NCELL, bool)
ever[np.unique(mon["cell"].to_numpy())] = True
aq = np.zeros(NCELL, dtype=np.uint8)
aq[ever] = np.clip(np.round(FINAL["TA"][0][ever] * 10), 1, 255)
with gzip.open(os.path.join(OUT, "alpha.bin.gz"), "wb", compresslevel=9) as f:
    f.write(aq.tobytes())

# what the harmonizer used, month by month
month_meta = []
for ym in range(NYM):
    sel = ym_of_day == ym
    share = {c: float((config[sel] == c).mean()) for c in ("S", "J", "TA", "T", "A", "none")}
    month_meta.append({"src": max(share, key=share.get), "nodata": round(share["none"], 3),
                       "modis": round(share["TA"] + share["T"] + share["A"], 3)})

meta = {
    "name": "BARA harmonized hotspot record",
    "generated_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
    "generated_with": "Python pipeline in this repository (pipeline/harmonize.py); code written with AI assistance (Claude)",
    "source": "NASA FIRMS active fire detections: MODIS Collection 6.1 (Terra, Aqua) and VIIRS 375 m (Suomi NPP, NOAA-20)",
    "unit": "VIIRS-equivalent hotspots (Suomi NPP 375 m reference)",
    "filters": "presumed vegetation fires (type 0); MODIS confidence >= 30; VIIRS confidence nominal or high",
    "grid": {"lon0": LON0, "lat0": LAT0, "res": RES, "nx": NX, "ny": NY},
    "first": "2000-11-01", "last_day": str(LAST), "months": NYM, "h_scale": HS,
    "years": year_meta, "mtd": mtd, "month_meta": month_meta,
    "train_years": [TRAIN_Y0, TRAIN_Y1], "factors": factors, "gamma_noaa20": gamma,
    "annual": annual, "days_per_source": days_per_source,
    "ingest": json.load(open(os.path.join(WORK, "ingest_stats.json"))),
}
json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"), separators=(",", ":"))
for cfg in validation["configs"]:
    pass
json.dump(validation, open(os.path.join(OUT, "validation.json"), "w"), separators=(",", ":"))
wide_d.select("cell", "day", "h", "M", "V", "J").write_parquet(os.path.join(WORK, "daily_harmonized.parquet"), compression="zstd")
print("done")
