# ABOUTME: Tests that no held-out or after-the-seal outcome can reach the open set.
# ABOUTME: Uses minimal hand-made records.
from record.seal import split, draw_holdouts


def rec(i, region="TX", kind="Solar", outcome="opened"):
    return dict(id=i, region=region, kind=kind, outcome=outcome)


def test_held_out_groups_and_later_outcomes_stay_sealed():
    at_seal = [rec("a"), rec("b", outcome="unfinished"), rec("c", region="CA"), rec("d", kind="Wind")]
    today = [rec("a"), rec("b", outcome="opened"), rec("c", region="CA"), rec("d", kind="Wind"), rec("e")]
    open_records, sealed = split(at_seal, today, {"regions": ["CA"], "kinds": ["Wind"]})
    assert {(r["id"], r["outcome"]) for r in open_records} == {("a", "opened"), ("b", "unfinished")}
    assert {r["id"] for r in sealed} == {"b", "c", "d", "e"}


def test_holdouts_are_repeatable():
    rs = [rec(str(i), region=f"S{i % 6}", kind=f"K{i % 5}") for i in range(900)]
    assert draw_holdouts(rs) == draw_holdouts(rs)
