# ABOUTME: Tests that forecasts never use information filed after the forecast day, and that scoring is right.
# ABOUTME: Uses hand-made project records.
import numpy as np
from record.forecast import KindAverage, errors, features, paired_interval, snapshot, to_iso, ym


def rec(**k):
    monthly = "https://x/eia860m/a.xlsx"
    base = dict(id="x", kind="Solar", region="TX", unit_mw=5.0, first_seen="2018-12", outcome="opened", outcome_date="2021-06",
                promises=[dict(as_of="2018-12", date="2019-12", status="P", url=monthly), dict(as_of="2019-12", date="2020-10", status="U", url=monthly),
                          dict(as_of="2020-12", date="2021-05", status="V", url=k.pop("last_url", monthly))])
    return base | k


def test_month_round_trip():
    assert to_iso(ym("2023-12")) == "2023-12"


def test_later_filings_do_not_change_features():
    day = ym("2019-12")
    trimmed = rec(promises=rec()["promises"][:2], outcome="unfinished", outcome_date=None)
    assert features(rec(), day) == features(trimmed, day)
    assert features(rec(), day)["slipped"] == 10


def test_snapshot_leaves_out_finished_and_unborn_projects():
    assert snapshot([rec()], ym("2021-06")) == [] and snapshot([rec()], ym("2018-11")) == []
    row = snapshot([rec()], ym("2020-12"))[0]
    assert row["opened"] and row["actual"] == ym("2021-06")


def test_opening_after_the_horizon_is_not_an_opening():
    assert snapshot([rec()], ym("2019-12"), horizon=6)[0]["opened"] is False


def test_past_official_date_becomes_next_month_and_errors_count_openings_only():
    late = rec(promises=rec()["promises"][:1])
    rows = snapshot([late, rec(outcome="cancelled")], ym("2020-12"))
    avg = KindAverage().fit(rows)
    assert avg.overall == 5
    assert errors(rows, np.array([ym("2021-01")] * 2)).tolist() == [5]


def test_paired_interval_brackets_the_mean():
    m, lo, hi = paired_interval(np.array([3.0, 4, 5, 6]), np.array([1.0, 1, 1, 1]), list("abcd"))
    assert m == 3.5 and lo <= m <= hi


def test_yearly_filing_counts_only_once_published():
    r = rec(last_url="https://x/eia860/a.zip")
    assert features(r, ym("2020-12"))["official"] == ym("2020-10")
    assert features(r, ym("2021-09"))["official"] == ym("2021-05")


def test_original_date_is_used_only_after_its_filing_is_published():
    r = rec(first_promise="2019-03", original_known="2019-12")
    assert np.isnan(features(r, ym("2020-08"))["from_original"])
    assert features(r, ym("2020-09"))["from_original"] == ym("2020-10") - ym("2019-03")
