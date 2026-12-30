# ABOUTME: Forecasts how many months after its official date an unfinished project will open.
# ABOUTME: Features use only filings made by the forecast day; comparisons are the official date and the kind average.
from __future__ import annotations

from collections import defaultdict

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor

HORIZON = 34  # months from forecast day in which an opening counts; equals Dec 2023 to Oct 2026
STATUS_ORDER = {"P": 0, "OT": 0, "L": 1, "T": 2, "U": 3, "V": 4, "TS": 5}
MIN_KIND = 30


def ym(s: str | None) -> int | None:
    """'2023-12' as a count of months, so dates subtract to whole months."""
    return None if s is None else int(s[:4]) * 12 + int(s[5:7]) - 1


def to_iso(m: int) -> str:
    return f"{m // 12}-{m % 12 + 1:02d}"


PUBLISH_LAG = 9  # a yearly filing is collected and published during the following year


def visible(rec: dict, day: int) -> list[dict]:
    """Promises that could be read on `day`. Yearly filings carry news from the year after their date, so a yearly
    one counts only from publication."""
    return [p for p in rec["promises"] if ym(p["as_of"]) + (0 if "eia860m" in p["url"] else PUBLISH_LAG) <= day]


def alive_at(rec: dict, day: int) -> bool:
    """Promised by `day` and, as far as filings up to `day` can show, still unfinished."""
    if ym(rec["first_seen"]) > day:
        return False
    end = ym(rec["outcome_date"])
    return rec["outcome"] == "unfinished" or (end is not None and end > day)


def features(rec: dict, day: int) -> dict:
    seen = visible(rec, day)
    born = ym(seen[0]["as_of"])
    dates = [ym(p["date"]) for p in seen]
    official, first = dates[-1], dates[0]
    moves = [(ym(p["as_of"]), b - a) for p, a, b in zip(seen[1:], dates, dates[1:]) if b != a]
    age = day - born
    known = rec.get("original_known")  # the yearly filing that states the original date, once published
    original = ym(rec["first_promise"]) if known and ym(known) + PUBLISH_LAG <= day else None
    pushes = [d for _, d in moves if d > 0]
    recent = sum(d for t, d in moves if t > day - 12)
    return dict(
        ahead=official - day, status=STATUS_ORDER.get(seen[-1]["status"], 0), age=age,
        moves=len(moves), slipped=official - first, slip_rate=(official - first) / max(age, 6),
        recent_slip=recent, since_move=day - (moves[-1][0] if moves else born),
        first_lead=first - born, pulled_in=sum(d < 0 for _, d in moves),
        from_original=official - original if original is not None else np.nan,
        stale=day - max(ym(p["as_of"]) for p in seen), last_push=pushes[-1] if pushes else 0,
        push_rate=len(pushes) / max(age, 6) * 12, lead_left=(official - day) / max(official - born, 1),
        unit_mw=rec["unit_mw"] if rec["unit_mw"] is not None else np.nan, month=official % 12, year=day // 12,
        kind=rec["kind"], region=rec["region"] or "?", official=official)


NUMERIC = ["ahead", "status", "age", "moves", "slipped", "slip_rate", "recent_slip", "since_move", "first_lead",
           "pulled_in", "unit_mw", "month", "stale", "last_push", "push_rate", "lead_left", "from_original"]


def snapshot(records: list[dict], day: int, horizon: int = HORIZON) -> list[dict]:
    """One row per project unfinished on `day`. `slip` is set when it opened within the horizon."""
    rows = []
    for r in records:
        if not alive_at(r, day) or not visible(r, day):
            continue
        row = features(r, day)
        end = ym(r["outcome_date"]) if r["outcome"] == "opened" else None
        row.update(id=r["id"], day=day, opened=end is not None and end <= day + horizon,
                   actual=end if end is not None and end <= day + horizon else None)
        rows.append(row)
    return rows


def official_forecast(row: dict) -> int:
    """The date in the latest filing, or next month when that date has already passed."""
    return max(row["official"], row["day"] + 1)


class KindAverage:
    """Official date plus the usual slip of that kind of project: the mean by default, or the median."""

    def __init__(self, stat=np.mean):
        self.stat = stat

    def fit(self, rows: list[dict]) -> "KindAverage":
        by = defaultdict(list)
        for r in rows:
            if r["opened"]:
                by[r["kind"]].append(r["actual"] - official_forecast(r))
        self.overall = float(self.stat([v for x in by.values() for v in x]))
        self.usual = {k: float(self.stat(v)) for k, v in by.items() if len(v) >= MIN_KIND}
        return self

    def predict(self, rows: list[dict]) -> np.ndarray:
        return np.array([max(official_forecast(r) + self.usual.get(r["kind"], self.overall), r["day"] + 1) for r in rows])


class Forecaster:
    """Median opening month if the project opens within the horizon, an 80% range, and the chance that it does."""

    def __init__(self, seed: int = 0, **params):
        self.params = dict(max_iter=300, learning_rate=0.04, max_leaf_nodes=15, min_samples_leaf=40,
                           l2_regularization=5.0, random_state=seed) | params

    def _x(self, rows: list[dict]) -> np.ndarray:
        kinds = np.array([self.kinds.get(r["kind"], np.nan) for r in rows], dtype=float)
        return np.column_stack([np.array([r[c] for r in rows], dtype=float) for c in NUMERIC] + [kinds])

    def fit(self, rows: list[dict]) -> "Forecaster":
        counts = defaultdict(int)
        for r in rows:
            counts[r["kind"]] += 1
        self.kinds = {k: i for i, k in enumerate(sorted(k for k, n in counts.items() if n >= MIN_KIND))}
        done = [r for r in rows if r["opened"]]
        x, y = self._x(done), np.array([r["actual"] - official_forecast(r) for r in done], dtype=float)
        cat = [len(NUMERIC)]
        self.models = {q: HistGradientBoostingRegressor(loss="quantile", quantile=q, categorical_features=cat,
                                                        **self.params).fit(x, y) for q in (0.1, 0.5, 0.9)}
        self.opens = HistGradientBoostingClassifier(categorical_features=cat, **(self.params | {"max_iter": 150})).fit(
            self._x(rows), [r["opened"] for r in rows])
        return self

    def predict(self, rows: list[dict]) -> dict[str, np.ndarray]:
        x = self._x(rows)
        base = np.array([official_forecast(r) for r in rows], dtype=float)
        floor = np.array([r["day"] + 1 for r in rows], dtype=float)
        q = np.sort(np.stack([m.predict(x) for m in self.models.values()]), axis=0)
        low, mid, high = (np.maximum(base + v, floor) for v in q)
        return dict(low=low, mid=mid, high=high, chance=self.opens.predict_proba(x)[:, 1])


def training_rows(records: list[dict], days: list[int], horizon: int = HORIZON) -> list[dict]:
    return [r for d in days for r in snapshot(records, d, horizon)]


def quarters_back(last: int, first: int) -> list[int]:
    return list(range(last, first, -3))


def forecast_all(records: list[dict], day: int, rows: list[dict]) -> dict[str, np.ndarray]:
    """Every method's forecast for `rows`, learned only from openings known by `day`. The average uses the last three
    years and the median all years, because each scored best that way in practice runs."""
    last = day - HORIZON
    history = training_rows(records, quarters_back(last, ym("2004-12")))
    recent = [r for r in history if r["day"] > last - 36]
    model = Forecaster().fit(history).predict(rows)
    return dict(official=np.array([official_forecast(r) for r in rows]), average=KindAverage().fit(recent).predict(rows),
                median=KindAverage(np.median).fit(history).predict(rows), model=model["mid"], **{k: model[k] for k in ("low", "high", "chance")})


def errors(rows: list[dict], predicted: np.ndarray) -> np.ndarray:
    """Absolute months of error for the projects that opened."""
    return np.array([abs(r["actual"] - p) for r, p in zip(rows, predicted) if r["opened"]])


def paired_interval(a: np.ndarray, b: np.ndarray, groups: list, seed: int = 0, n: int = 2000) -> tuple[float, float, float]:
    """Mean of a-b with a 95% bootstrap interval that resamples whole groups, such as plants."""
    d = defaultdict(list)
    for g, x in zip(groups, a - b):
        d[g].append(x)
    sums, sizes = np.array([sum(v) for v in d.values()]), np.array([len(v) for v in d.values()])
    pick = np.random.default_rng(seed).integers(0, len(sums), (n, len(sums)))
    boot = sums[pick].sum(1) / sizes[pick].sum(1)
    return float((a - b).mean()), float(np.quantile(boot, 0.025)), float(np.quantile(boot, 0.975))
