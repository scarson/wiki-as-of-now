# ABOUTME: Reads EIA's original 860 and 860M spreadsheets into one table of planned, operating and cancelled units.
# ABOUTME: Keeps each file's own column names beside the values, so a quote can be shown exactly as filed.
"""python -m record.eia_original --files DIR --out original.parquet"""
from __future__ import annotations

import argparse
import concurrent.futures
import io
import pathlib
import re
import zipfile

import pandas as pd

FIELDS = {
    "plant": ("PLNTCODE", "PLANT_CODE", "Plant Code", "Plant ID"),
    "unit": ("GENCODE", "GENERATOR_ID", "GENERATOR_CODE", "Generator ID"),
    "status": ("STATUS", "PROPOSED_STATUS", "Status"),
    "original_month": ("ORGMNTH", "ORG_MONTH", "EFFECTIVE_MONTH", "Effective Month"),
    "original_year": ("ORGYEAR", "ORG_YEAR", "EFFECTIVE_YEAR", "Effective Year"),
    "planned_month": ("CURMONTH", "CURRENT_MONTH", "Current Month", "Planned Operation Month"),
    "planned_year": ("CURYEAR", "CURRENT_YEAR", "Current Year", "Planned Operation Year"),
    "opened_month": ("INSVMONTH", "OPERATING_MONTH", "Operating Month"),
    "opened_year": ("INSVYEAR", "OPERATING_YEAR", "Operating Year"),
}
NUMBERS = [f for f in FIELDS if f.endswith(("_month", "_year"))]


def clean(v) -> str:
    """Cell text with spreadsheet floats such as 55454.0 written as filed."""
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return "" if v is None else str(v).strip()


def pick_columns(header: list[str]) -> dict[str, int]:
    names = [re.sub(r"\s+", " ", clean(h)) for h in header]
    lower = [n.lower() for n in names]
    out = {}
    for f, options in FIELDS.items():
        for o in options:
            if o.lower() in lower:
                out[f] = lower.index(o.lower())
                break
    return out


def table_rows(rows: list[list], file: str, sheet: str) -> list[dict]:
    """Rows below the header line, which some files put under a title."""
    for i, row in enumerate(rows[:6]):
        cols = pick_columns(row)
        if "plant" in cols and "unit" in cols:
            break
    else:
        return []
    names = {f: re.sub(r"\s+", " ", clean(rows[i][c])) for f, c in cols.items()}
    labels = "|".join(f"{f}={n}" for f, n in names.items())
    out = []
    for r in rows[i + 1:]:
        v = {f: clean(r[c]) if c < len(r) else "" for f, c in cols.items()}
        if v["plant"].isdigit() and v["unit"]:
            out.append(v | {"file": file, "sheet": sheet, "labels": labels})
    return out


def sheet_kind(name: str) -> str | None:
    n = name.lower()
    if "cancel" in n and "retired" not in n:
        return "stopped"
    if n.startswith(("prg", "prop", "planned")):
        return "planned"
    if n.startswith(("geny", "exist", "oper")):
        return "operating"
    return "retired" if n.startswith("ret") else None


def read_file(path: str) -> pd.DataFrame:
    from python_calamine import CalamineWorkbook
    p = pathlib.Path(path)
    out: list[dict] = []

    def workbook(data: bytes) -> None:
        w = CalamineWorkbook.from_filelike(io.BytesIO(data))
        for s in w.sheet_names:
            if (kind := sheet_kind(s)):
                out.extend(table_rows(w.get_sheet_by_name(s).to_python(), p.stem, kind))

    if p.suffix == ".xlsx":
        workbook(p.read_bytes())
    else:
        z = zipfile.ZipFile(p)
        for n in z.namelist():
            base = n.rsplit("/", 1)[-1].lower()
            if "gen" not in base or "owner" in base or "multifuel" in base or base.startswith("pcg") or re.match(r"3_[2-9]", base):
                continue
            if base.endswith((".xls", ".xlsx")):
                workbook(z.read(n))
            elif base.endswith(".dbf") and (kind := sheet_kind(base)):
                out.extend(table_rows(dbf_rows(z.read(n)), p.stem, kind))
    d = pd.DataFrame(out)
    for c in NUMBERS:
        d[c] = pd.to_numeric(d[c], errors="coerce").astype("Int32") if c in d else pd.array([pd.NA] * len(d), dtype="Int32")
    return d


def dbf_rows(data: bytes) -> list[list]:
    """Header and records of a dBASE III table, which the 2001 to 2003 filings use."""
    n, head, size = int.from_bytes(data[4:8], "little"), int.from_bytes(data[8:10], "little"), int.from_bytes(data[10:12], "little")
    fields = []
    for o in range(32, head - 1, 32):
        if data[o] == 13:
            break
        fields.append((data[o:o + 11].split(b"\0")[0].decode("ascii"), data[o + 16]))
    rows: list[list] = [[f for f, _ in fields]]
    for i in range(n):
        rec, at, row = data[head + i * size:head + (i + 1) * size], 1, []
        for _, width in fields:
            row.append(rec[at:at + width].decode("latin1").strip())
            at += width
        rows.append(row)
    return rows


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--files", required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    files = sorted(str(p) for p in pathlib.Path(a.files).iterdir() if p.suffix in (".zip", ".xlsx"))
    with concurrent.futures.ProcessPoolExecutor(4) as pool:
        d = pd.concat(pool.map(read_file, files), ignore_index=True)
    d["plant"] = d.plant.astype("int64")
    for c in ("status", "unit", "file", "sheet", "labels"):
        d[c] = d[c].astype("string")
    d.to_parquet(a.out)
    got = d.groupby("file").sheet.agg(lambda s: ",".join(sorted(set(s))))
    print(len(files), "files,", len(d), "rows,", got.value_counts().to_dict())


if __name__ == "__main__":
    main()
