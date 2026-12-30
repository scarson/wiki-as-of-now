# ABOUTME: Tests that EIA filings become correct promise histories, outcomes and evidence, and respect the cutoff.
# ABOUTME: Uses small hand-made filing tables; no network and no real registry data.
import pandas as pd
from record.registry_eia import unit_table, group_projects, months_between, filing_url, kind_from_codes

T = pd.Timestamp


def filings(rows):
    f = pd.DataFrame(rows, columns=["plant_id_eia", "generator_id", "as_of", "source", "status", "promised"])
    f["as_of"], f["promised"] = pd.to_datetime(f.as_of), pd.to_datetime(f.promised)
    f["capacity_mw"], f["tech"], f["utility_id_eia"] = 10.0, "Solar Photovoltaic", 1
    return f


def openings(rows):
    o = pd.DataFrame(rows, columns=["plant_id_eia", "generator_id", "opened", "original"])
    o["opened"], o["original"] = pd.to_datetime(o.opened), pd.to_datetime(o.original)
    return o


OTHER = (9, "Z", "2020-12-31", "860", "OP", None)
PLANTS = pd.DataFrame({"plant_name_eia": ["Sun One"], "state": ["TX"]}, index=pd.Index([1]))


def test_first_later_and_actual_dates_are_kept():
    f = filings([(1, "A", "2017-12-31", "860", "P", "2018-06-01"), (1, "A", "2018-12-31", "860", "U", "2019-09-01"),
                 (1, "A", "2019-12-31", "860", "OP", None), OTHER])
    u = unit_table(f, openings([(1, "A", "2019-11-01", "2018-06-01")]), T("2023-12-31"))
    p = group_projects(u, PLANTS)[0]
    assert (p["first_promise"], p["outcome"], p["outcome_date"], p["months_late"]) == ("2018-06", "opened", "2019-11", 17)
    assert [s["date"] for s in p["promises"]] == ["2018-06", "2019-09"]
    assert "Planned Operation Month 6, Planned Operation Year 2018" in p["promise_evidence"]["quote"]
    assert "Operating Month 11, Operating Year 2019" in p["outcome_evidence"]["quote"]
    assert p["outcome_evidence"]["url"].endswith("eia8602019.zip")


def test_cancelled_and_quiet_projects_are_told_apart():
    f = filings([(1, "A", "2017-12-31", "860", "P", "2018-06-01"), (1, "A", "2018-12-31", "860", "CN", None),
                 (1, "B", "2017-12-31", "860", "P", "2018-06-01"), OTHER])
    u = unit_table(f, openings([]), T("2023-12-31")).set_index("generator_id")
    assert u.outcome.to_dict() == {"A": "cancelled", "B": "went quiet"}


def test_still_promised_in_the_last_filing_is_unfinished():
    f = filings([(1, "A", "2020-12-31", "860", "P", "2022-06-01"), OTHER])
    assert unit_table(f, openings([]), T("2023-12-31")).outcome.tolist() == ["unfinished"]


def test_units_promised_together_are_one_project():
    f = filings([(1, x, "2017-12-31", "860", "P", "2018-06-01") for x in "AB"] + [OTHER])
    p = group_projects(unit_table(f, openings([]), T("2023-12-31")), PLANTS)
    assert len(p) == 1 and p[0]["mw"] == 20.0 and p[0]["unit_label"] == "A and 1 more"


def test_promises_filed_after_opening_are_dropped():
    f = filings([(1, "A", "2017-12-31", "860", "P", "2018-06-01"), (1, "A", "2019-12-31", "860", "P", "2021-01-01"), OTHER])
    u = unit_table(f, openings([(1, "A", "2018-08-01", None)]), T("2023-12-31"))
    assert u.last_promise.iloc[0] == T("2018-06-01")


def test_months_and_links():
    assert months_between(T("2020-11-01"), T("2021-02-01")) == 3
    assert filing_url("860M", T("2023-01-31")).endswith("january_generator2023.xlsx")


def test_kind_is_derived_from_codes():
    assert kind_from_codes("WND", "WT") == "Onshore Wind Turbine"
    assert kind_from_codes("NG", "CA") == "Natural Gas Fired Combined Cycle"
    assert kind_from_codes("BIT", "ST") == "Conventional Steam Coal"
    assert kind_from_codes(None, None) == "All Other"


def test_a_code_reused_after_years_of_silence_is_not_an_opening():
    f = filings([(1, "A", "2002-12-31", "860", "P", "2003-06-01"), (1, "A", "2019-12-31", "860", "OP", None), OTHER])
    assert unit_table(f, openings([(1, "A", "2019-05-01", None)]), T("2023-12-31")).outcome.tolist() == ["went quiet"]


def test_years_in_cancelled_filings_are_not_silence():
    f = filings([(1, "A", f"{y}-12-31", "860", "P" if y == 2002 else "IP", "2003-06-01" if y == 2002 else None) for y in range(2002, 2012)]
                + [(1, "A", "2012-12-31", "860", "OP", None), OTHER])
    assert unit_table(f, openings([(1, "A", "2012-05-01", None)]), T("2023-12-31")).outcome.tolist() == ["opened"]
