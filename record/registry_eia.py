# ABOUTME: Builds promise-to-outcome project records from US EIA-860/860M power plant filings (PUDL tables).
# ABOUTME: Each record holds every dated promise, the opening or cancellation, and the filing row behind each side.
"""Deterministic and LLM-free. `cutoff` limits everything to what had been filed by that day, so a record
built with a cutoff can never contain a later promise or outcome."""
from __future__ import annotations

import calendar
import itertools

import pandas as pd

KEYS = ["plant_id_eia", "generator_id"]
MAX_YEARS_AHEAD = 40  # a later planned date is a typing error in the filing, such as the year 2201
MAX_SILENCE = 60  # months without any filing after which an operating unit with the same code is not the same project
# EIA-860 status codes of generators that are promised but not yet operating.
PROPOSED_CODES = {"P", "L", "T", "U", "V", "TS", "OT"}
CANCELLED_CODES = {"CN": "cancelled", "IP": "postponed indefinitely"}
STATUS_TEXT = {
    "P": "planned, approvals not started", "L": "approvals pending", "T": "approvals received",
    "U": "under construction, half or less complete", "V": "under construction, more than half complete",
    "TS": "construction complete, not yet operating", "OT": "other",
    "CN": "cancelled", "IP": "indefinitely postponed",
}
LATEST_YEARLY = 2025  # the newest yearly filing sits outside the archive folder
MONTHS = [m.lower() for m in calendar.month_name]


COAL = {"BIT", "SUB", "LIG", "WC", "RC", "ANT"}
OIL = {"DFO", "RFO", "KER", "JF", "WO"}
GAS_BY_MOVER = {"CT": "Natural Gas Fired Combined Cycle", "CA": "Natural Gas Fired Combined Cycle",
                "CS": "Natural Gas Fired Combined Cycle", "CC": "Natural Gas Fired Combined Cycle",
                "GT": "Natural Gas Fired Combustion Turbine", "IC": "Natural Gas Internal Combustion Engine",
                "ST": "Natural Gas Steam Turbine"}
KIND_BY_FUEL = {"SUN": "Solar Photovoltaic", "NUC": "Nuclear", "GEO": "Geothermal", "LFG": "Landfill Gas",
                "MWH": "Batteries", "WDS": "Wood/Wood Waste Biomass", "WDL": "Wood/Wood Waste Biomass",
                "BLQ": "Wood/Wood Waste Biomass", "MSW": "Municipal Solid Waste", "MSB": "Municipal Solid Waste",
                "PC": "Petroleum Coke", "OG": "Other Gases", "BFG": "Other Gases", "OBG": "Other Waste Biomass",
                "OBS": "Other Waste Biomass", "OBL": "Other Waste Biomass", "AB": "Other Waste Biomass"}


def kind_from_codes(fuel: str | None, mover: str | None) -> str:
    """EIA's technology name for filings that predate that column, from its fuel and prime mover codes."""
    if fuel in KIND_BY_FUEL:
        return "Solar Thermal without Energy Storage" if fuel == "SUN" and mover == "ST" else KIND_BY_FUEL[fuel]
    if fuel == "WND":
        return "Offshore Wind Turbine" if mover == "WS" else "Onshore Wind Turbine"
    if fuel == "WAT":
        return "Hydroelectric Pumped Storage" if mover == "PS" else "Conventional Hydroelectric"
    if fuel == "NG":
        return GAS_BY_MOVER.get(mover, "Other Natural Gas")
    if fuel in COAL:
        return "Conventional Steam Coal"
    return "Petroleum Liquids" if fuel in OIL else "All Other"


def filing_url(source: str, as_of: pd.Timestamp) -> str:
    base = "https://www.eia.gov/electricity/data"
    if source == "860" and as_of.year == LATEST_YEARLY:
        return f"{base}/eia860/xls/eia860{as_of.year}.zip"
    if source == "860":
        return f"{base}/eia860/archive/xls/eia860{as_of.year}.zip"
    return f"{base}/eia860m/archive/xls/{MONTHS[as_of.month]}_generator{as_of.year}.xlsx"


def month_end(ts: pd.Timestamp) -> pd.Timestamp:
    return ts + pd.offsets.MonthEnd(0)


def months_between(a: pd.Timestamp, b: pd.Timestamp) -> int:
    """Whole calendar months from a to b; negative when b is earlier."""
    return (b.year - a.year) * 12 + (b.month - a.month)


def load_filings(raw: str, cutoff: pd.Timestamp) -> pd.DataFrame:
    """One row per unit and filing, for filings whose as-of day is on or before `cutoff`."""
    a = pd.read_parquet(f"{raw}/core_eia860__scd_generators.parquet")
    a = a[a.data_maturity == "final"]
    a["as_of"] = pd.to_datetime(a.report_date) + pd.offsets.YearEnd(0)
    a["source"] = "860"
    m = pd.read_parquet(f"{raw}/eia860m.parquet")
    m["as_of"] = pd.to_datetime(m.report_date) + pd.offsets.MonthEnd(0)
    m["source"] = "860M"
    cols = KEYS + ["as_of", "source", "operational_status_code", "current_planned_generator_operating_date",
                   "capacity_mw", "technology_description", "utility_id_eia",
                   "energy_source_code_1", "prime_mover_code"]
    f = pd.concat([a[cols], m[cols]], ignore_index=True)
    f = f[f.as_of <= cutoff]
    f = f.rename(columns={"operational_status_code": "status",
                          "current_planned_generator_operating_date": "promised",
                          "technology_description": "tech"})
    f["promised"] = pd.to_datetime(f.promised)
    f.loc[f.promised > f.as_of + pd.DateOffset(years=MAX_YEARS_AHEAD), "promised"] = pd.NaT
    f["status"] = f.status.astype("string").fillna("")
    missing = f.tech.isna()
    codes = f.loc[missing, ["energy_source_code_1", "prime_mover_code"]].astype(object).where(lambda d: d.notna(), None)
    f["tech"] = f.tech.astype(object)
    f.loc[missing, "tech"] = [kind_from_codes(*c) for c in codes.itertuples(index=False)]
    # An annual filing and the December monthly filing share a day; the monthly one is kept last.
    return f.sort_values(KEYS + ["as_of", "source"]).reset_index(drop=True)


def load_plants(raw: str) -> pd.DataFrame:
    m = pd.read_parquet(f"{raw}/eia860m.parquet",
                        columns=["plant_id_eia", "report_date", "plant_name_eia", "state", "county", "latitude", "longitude"])
    m = m.sort_values("report_date").groupby("plant_id_eia").last()
    try:
        n = pd.read_parquet(f"{raw}/core_eia__entity_plants.parquet").set_index("plant_id_eia")
        n = n[[c for c in ["plant_name_eia", "state", "county", "latitude", "longitude"] if c in n]]
        m = m.combine_first(n)
    except FileNotFoundError:
        pass
    return m


def load_openings(raw: str, cutoff: pd.Timestamp) -> pd.DataFrame:
    """First commercial operation month per unit; blank when it falls after `cutoff`."""
    e = pd.read_parquet(f"{raw}/core_eia__entity_generators.parquet",
                        columns=KEYS + ["generator_operating_date", "original_planned_generator_operating_date"])
    e["opened"] = pd.to_datetime(e.generator_operating_date)
    e["original"] = pd.to_datetime(e.original_planned_generator_operating_date)
    e.loc[e.opened > cutoff, "opened"] = pd.NaT
    return e[KEYS + ["opened", "original"]]


def unit_table(filings: pd.DataFrame, openings: pd.DataFrame, cutoff: pd.Timestamp) -> pd.DataFrame:
    """One row per unit that was ever promised before it operated, with its promise list and outcome."""
    rows = []
    op = {(p, g): (o, r) for p, g, o, r in openings[KEYS + ["opened", "original"]].itertuples(index=False)}
    prop = filings[filings.status.isin(PROPOSED_CODES) & filings.promised.notna()]
    wanted = pd.MultiIndex.from_frame(prop[KEYS].drop_duplicates())
    ever = filings[pd.MultiIndex.from_frame(filings[KEYS]).isin(wanted)].sort_values(KEYS + ["as_of", "source"])
    last_annual = filings[filings.source == "860"].as_of.max()
    last_monthly = filings[filings.source == "860M"].as_of.max() if (filings.source == "860M").any() else last_annual
    quiet_before = min(last_annual, last_monthly)
    cols = KEYS + ["as_of", "source", "status", "promised", "capacity_mw", "tech", "utility_id_eia"]
    for key, group in itertools.groupby(ever[cols].itertuples(index=False), key=lambda r: (r[0], r[1])):
        g = list(group)
        opened, original = op.get(key, (pd.NaT, pd.NaT))
        promised = [r for r in g if r.status in PROPOSED_CODES and not pd.isna(r.promised)]
        if not pd.isna(opened):
            # Filings made after the unit was already running are corrections, not promises.
            limit = month_end(opened) + pd.offsets.MonthEnd(1)
            promised = [r for r in promised if r.as_of < limit]
        if not promised:
            continue
        if not pd.isna(opened) and silent_months(g, promised[-1].as_of, opened) > MAX_SILENCE:
            opened = pd.NaT
            g = [r for r in g if r.as_of <= promised[-1].as_of]
        steps, prev = [], None
        for r in promised:
            if (r.promised, r.status) != prev:
                steps.append((r.as_of, r.promised, r.status, r.source))
                prev = (r.promised, r.status)
        first, last = promised[0], promised[-1]
        after = [r for r in g if r.as_of > last.as_of]
        stopped = [r for r in after if r.status in CANCELLED_CODES]
        running = [r for r in after if r.status not in CANCELLED_CODES and r.status not in PROPOSED_CODES]
        outcome, out_date, seen = "unfinished", pd.NaT, None
        if not pd.isna(opened):
            outcome, out_date, seen = "opened", opened, running[0] if running else None
        elif stopped:
            outcome = "cancelled" if stopped[-1].status == "CN" else "postponed"
            out_date, seen = stopped[0].as_of, stopped[0]
        elif running:
            outcome = "unclear"  # runs in a later filing but no operation month was ever filed
        elif last.as_of < quiet_before:
            outcome, out_date = "went quiet", last.as_of
        rows.append(dict(
            plant_id=key[0], generator_id=key[1], tech=first.tech if pd.isna(last.tech) else last.tech,
            mw=None if pd.isna(last.capacity_mw) else float(last.capacity_mw), utility_id=last.utility_id_eia,
            first_seen=first.as_of, first_source=first.source, first_status=first.status, first_promise=first.promised,
            original_promise=original, steps=steps, last_promise=last.promised, last_seen=last.as_of,
            outcome=outcome, outcome_date=out_date,
            outcome_source=(seen.source, seen.as_of, seen.status) if seen else None))
    return pd.DataFrame(rows)


def silent_months(filings: list, last_promise: pd.Timestamp, opened: pd.Timestamp) -> int:
    """Longest run of months between the last promise and the opening in which no filing mentions the unit."""
    days = [last_promise, *(r.as_of for r in filings if last_promise < r.as_of < opened), opened]
    return max(months_between(a, b) for a, b in zip(days, days[1:]))


def group_projects(units: pd.DataFrame, plants: pd.DataFrame) -> list[dict]:
    """Units of one plant promised in the same filing, with the same technology, first date and fate, are one project."""
    out = []
    u = units.copy()
    keys = ["plant_id", "tech", "first_seen", "first_promise", "outcome", "outcome_date"]
    for k, g in u.groupby(keys, dropna=False, sort=True):
        g = g.sort_values("generator_id")
        lead = g.loc[g.steps.map(len).idxmax()]
        p = plants.loc[k[0]] if k[0] in plants.index else None
        out.append(project_record(k, g, lead, p))
    return out


def iso(ts) -> str | None:
    return None if ts is None or pd.isna(ts) else pd.Timestamp(ts).strftime("%Y-%m")


def project_record(k, g: pd.DataFrame, lead, plant) -> dict:
    plant_id, tech, first_seen, first_promise, outcome, outcome_date = k
    units = list(g.generator_id)
    name = str(plant.plant_name_eia) if plant is not None and pd.notna(plant.plant_name_eia) else f"Plant {plant_id}"
    unit_label = units[0] if len(units) == 1 else f"{units[0]} and {len(units) - 1} more"
    f = first_promise
    rec = dict(
        id=f"eia-{plant_id}-{units[0]}-{pd.Timestamp(first_seen):%Y%m}".replace(" ", "_"),
        source="EIA", name=name, units=units, unit_label=unit_label, kind=tech, country="US",
        region=str(plant.state) if plant is not None and pd.notna(plant.state) else None,
        mw=round(float(g.mw.sum()), 1) if g.mw.notna().any() else None,
        unit_mw=round(float(g.mw.max()), 1) if g.mw.notna().any() else None,
        first_seen=iso(first_seen), first_promise=iso(f), original_promise=iso(lead.original_promise),
        started_before_record=bool(pd.Timestamp(first_seen) <= pd.Timestamp("2001-12-31")),
        promises=[dict(as_of=iso(a), date=iso(d), status=s, url=filing_url(src, a)) for a, d, s, src in lead.steps],
        outcome=outcome, outcome_date=iso(outcome_date),
    )
    rec["promise_evidence"] = dict(
        quote=f"Plant Code {plant_id}, Generator ID {units[0]}, Status {lead.first_status}, "
              f"Planned Operation Month {f.month}, Planned Operation Year {f.year}",
        url=filing_url(lead.first_source, first_seen))
    rec["outcome_evidence"] = outcome_evidence(plant_id, units[0], outcome, outcome_date, lead)
    if outcome == "opened":
        rec["months_late"] = months_between(pd.Timestamp(f), pd.Timestamp(outcome_date))
    return rec


def outcome_evidence(plant_id, unit, outcome, outcome_date, lead) -> dict | None:
    if lead.outcome_source is None:
        return None
    src, as_of, status = lead.outcome_source
    quote = f"Plant Code {plant_id}, Generator ID {unit}, Status {status}"
    if outcome == "opened":
        d = pd.Timestamp(outcome_date)
        quote += f", Operating Month {d.month}, Operating Year {d.year}"
    return dict(quote=quote, url=filing_url(src, as_of))
