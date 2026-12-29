# ABOUTME: Checks registry records against EIA's original spreadsheets and quotes the cells exactly as filed.
# ABOUTME: Adds the original planned date from the first yearly filing, and cancellations EIA lists on their own sheet.
from __future__ import annotations

import re
from collections import defaultdict

import pandas as pd

from record.registry_eia import CANCELLED_CODES, filing_url, months_between

QUOTED = {"planned": ("planned_month", "planned_year"), "original": ("original_month", "original_year"),
          "opened": ("opened_month", "opened_year")}


def file_day(file: str) -> pd.Timestamp:
    """The day a file speaks for: year end for 'a2019', month end for 'm2023-01'."""
    return pd.Timestamp(f"{file[1:]}-12-31") if file[0] == "a" else pd.Timestamp(f"{file[1:]}-01") + pd.offsets.MonthEnd(0)


def file_of(url: str) -> str:
    m = re.search(r"([a-z]+)_generator(\d{4})", url)
    if not m:
        return "a" + re.search(r"eia860(\d{4})", url)[1]
    return "m" + pd.Timestamp(f"{m[1]} 1 {m[2]}").strftime("%Y-%m")


def file_url(file: str) -> str:
    return filing_url("860" if file[0] == "a" else "860M", file_day(file))


def code(status: str) -> str:
    """'(V) Under construction, ...' and 'V' are the same status."""
    m = re.match(r"\((\w+)\)", status)
    return m[1] if m else status


class Originals:
    def __init__(self, table: pd.DataFrame, units: set[tuple[int, str]], cutoff: pd.Timestamp):
        keep = table[pd.MultiIndex.from_frame(table[["plant", "unit"]]).isin(units)]
        keep = keep[keep.file.map({f: file_day(f) <= cutoff for f in keep.file.unique()}).astype(bool)]
        self.rows: dict[tuple[int, str], list[dict]] = defaultdict(list)
        for r in keep.astype(object).where(keep.notna(), None).to_dict("records"):
            r["day"] = file_day(r["file"])
            self.rows[r["plant"], r["unit"]].append(r)
        for v in self.rows.values():
            v.sort(key=lambda r: (r["day"], r["file"][0]))

    def find(self, key, sheets: tuple[str, ...], file: str) -> dict | None:
        return next((r for r in self.rows.get(key, []) if r["file"] == file and r["sheet"] in sheets), None)


def month_of(row: dict, which: str) -> str | None:
    m, y = (row[c] for c in QUOTED[which])
    return f"{y}-{m:02d}" if y and m and 1 <= m <= 12 else None


def quote(row: dict, *which: str) -> str:
    """The row's cells under the column names that file uses."""
    names = dict(p.split("=", 1) for p in row["labels"].split("|"))
    fields = ["plant", "unit", "status"] + [c for w in which for c in QUOTED[w]]
    return ", ".join(f"{names[f]}: {row[f]}" for f in fields if f in names and row[f] not in (None, ""))


def confirm(rec: dict, originals: Originals) -> dict:
    """The record with quotes from the original files. `checked` says which sides matched the original cells."""
    plant = int(rec["id"].split("-")[1])
    key = (plant, rec["units"][0])
    rec = dict(rec, checked=dict(promise=False, outcome=None))
    first = rec["promises"][0]
    row = originals.find(key, ("planned",), file_of(first["url"]))
    if row and month_of(row, "planned") == first["date"]:
        rec["checked"]["promise"] = True
        rec["promise_evidence"] = dict(quote=quote(row, "planned"), url=file_url(row["file"]))
    rec["first_filed"] = first["date"]
    yearly = next((r for r in originals.rows.get(key, []) if r["sheet"] == "planned" and r["file"][0] == "a"), None)
    original = month_of(yearly, "original") if yearly else None
    # A filing seen earlier outranks a later claim about what the original date was, unless that claim is older still.
    if original and original < first["date"] and int(first["date"][:4]) - int(original[:4]) <= 15:
        rec["first_promise"] = original
        rec["promise_evidence"] = dict(quote=quote(yearly, "original", "planned"), url=file_url(yearly["file"]))
        rec["checked"]["promise"] = True
        rec["original_known"] = yearly["day"].strftime("%Y-%m")
    if rec["outcome"] in ("went quiet", "unfinished", "cancelled", "postponed"):
        rec = with_cancellation(rec, originals.rows.get(key, []))
    elif rec["outcome"] == "opened":
        rec["checked"]["outcome"] = False
        for r in originals.rows.get(key, []):
            if r["sheet"] in ("operating", "retired") and month_of(r, "opened") == rec["outcome_date"]:
                rec["checked"]["outcome"] = True
                rec["outcome_evidence"] = dict(quote=quote(r, "opened"), url=file_url(r["file"]))
                break
        rec["months_late"] = months_between(pd.Timestamp(rec["first_promise"]), pd.Timestamp(rec["outcome_date"]))
    return rec


def with_cancellation(rec: dict, rows: list[dict]) -> dict:
    last = pd.Timestamp(rec["promises"][-1]["as_of"])
    live = [r["day"] for r in rows if r["sheet"] == "planned" and code(r["status"]) not in CANCELLED_CODES]
    after = max([last, *live])
    for r in rows:
        stop = code(r["status"] or "")
        if r["day"] > after and (r["sheet"] == "stopped" or stop in CANCELLED_CODES):
            rec["outcome"] = {"CN": "cancelled", "IP": "postponed"}.get(stop, "cancelled or postponed")
            rec["outcome_date"] = r["day"].strftime("%Y-%m")
            where = "" if r["status"] else ", listed under Canceled or Postponed"
            rec["outcome_evidence"] = dict(quote=quote(r) + where, url=file_url(r["file"]))
            rec["checked"]["outcome"] = True
            return rec
    if rec["outcome"] in ("cancelled", "postponed"):
        rec["checked"]["outcome"] = False
    return rec
