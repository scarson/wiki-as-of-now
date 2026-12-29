# ABOUTME: Tests that records are confirmed only by matching original cells, and that original dates and cancellations are read.
# ABOUTME: Uses small hand-made tables shaped like the parsed spreadsheets.
import pandas as pd
from record.confirm_eia import Originals, confirm, file_of, file_url
from record.eia_original import table_rows

LABELS = "plant=Plant Code|unit=Generator ID|status=Status|original_month=Effective Month|original_year=Effective Year|planned_month=Current Month|planned_year=Current Year|opened_month=Operating Month|opened_year=Operating Year"
COLS = ["file", "sheet", "plant", "unit", "status", "original_month", "original_year", "planned_month", "planned_year", "opened_month", "opened_year"]


def originals(rows, cutoff="2030-01-01"):
    t = pd.DataFrame(rows, columns=COLS)
    t = t.astype({c: "Int32" for c in COLS if c.endswith(("_month", "_year"))})
    t["labels"] = LABELS
    return Originals(t, {(1, "A")}, pd.Timestamp(cutoff))


def rec(outcome="opened", date="2019-11"):
    return dict(id="eia-1-A-201712", units=["A"], first_promise="2018-06", outcome=outcome, outcome_date=date, outcome_evidence=None,
                promises=[dict(as_of="2017-12", date="2018-06", status="P", url=file_url("a2017"))])


PLAN = ("a2017", "planned", 1, "A", "P", 3, 2017, 6, 2018, None, None)
OPEN = ("a2019", "operating", 1, "A", "OP", None, None, None, None, 11, 2019)


def test_original_date_is_the_first_promise_with_cells_as_filed():
    r = confirm(rec(), originals([PLAN, OPEN]))
    assert (r["first_promise"], r["first_filed"], r["months_late"]) == ("2017-03", "2018-06", 32)
    assert r["promise_evidence"]["quote"] == "Plant Code: 1, Generator ID: A, Status: P, Effective Month: 3, Effective Year: 2017, Current Month: 6, Current Year: 2018"
    assert r["outcome_evidence"]["quote"] == "Plant Code: 1, Generator ID: A, Status: OP, Operating Month: 11, Operating Year: 2019"
    assert r["checked"] == {"promise": True, "outcome": True}


def test_a_date_that_differs_from_the_original_is_not_confirmed():
    wrong = PLAN[:5] + (None, None, 7, 2018, None, None)
    assert confirm(rec(), originals([wrong]))["checked"] == {"promise": False, "outcome": False}


def test_cancellation_sheet_ends_a_quiet_project_but_not_one_planned_again_later():
    stop = ("m2020-02", "stopped", 1, "A", None) + (None,) * 6
    r = confirm(rec("went quiet", "2017-12"), originals([PLAN, stop]))
    assert (r["outcome"], r["outcome_date"]) == ("cancelled or postponed", "2020-02")
    back = ("m2021-02", "planned", 1, "A", "(P) Planned", None, None, 6, 2022, None, None)
    assert confirm(rec("unfinished", None), originals([PLAN, stop, back]))["outcome"] == "unfinished"


def test_files_after_the_cutoff_are_invisible():
    assert confirm(rec("went quiet", "2017-12"), originals([PLAN, ("m2024-02", "stopped", 1, "A", None) + (None,) * 6], "2023-12-31"))["outcome"] == "went quiet"


def test_links_round_trip_and_titles_above_the_header_are_skipped():
    assert [file_of(file_url(f)) for f in ("a2010", "m2023-01")] == ["a2010", "m2023-01"]
    rows = [["Inventory of Planned Generators"], [], ["Plant ID", "Generator ID", "Planned Operation Month", "Planned Operation Year"], [5.0, "GT1", 3.0, 2024.0], ["Note", "", "", ""]]
    got = table_rows(rows, "m2023-01", "planned")
    assert len(got) == 1 and got[0]["planned_year"] == "2024" and "planned_month=Planned Operation Month" in got[0]["labels"]
