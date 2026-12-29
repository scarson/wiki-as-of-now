// ABOUTME: Unit tests for the marker-governs-year eligibility filter.
import { describe, it, expect } from "vitest";
import { yearOccurrences, governedYears } from "../../src/detector/governs";

describe("yearOccurrences", () => {
  it("returns each 4-digit year with its character span, in order", () => {
    const occ = yearOccurrences("built in 1910 and 2024");
    expect(occ).toEqual([
      { value: 1910, start: 9, end: 13 },
      { value: 2024, start: 18, end: 22 },
    ]);
  });
});

describe("governedYears (identity baseline — before discriminators)", () => {
  it("returns all past years when none are incidental", () => {
    expect(governedYears("X is expected to deliver in 2020", "is expected to", [2020])).toEqual([2020]);
  });
  it("returns distinct values only", () => {
    expect(governedYears("expected in 2020, again in 2020", "expected to", [2020])).toEqual([2020]);
  });
});

describe("governedYears — cross-clause aside (§2.1) + dateline guard (§2.2)", () => {
  it("DROPS an incidental year in a trailing participial aside", () => {
    // marker 'will'; 1910 is in ", built in 1910"
    expect(governedYears("It will replace the Portal Bridge, built in 1910", "will", [1910])).toEqual([]);
  });
  it("DROPS an incidental year in an embedded aside before the marker", () => {
    expect(governedYears("The bridge, completed in 1998, will be replaced", "will", [1998])).toEqual([]);
  });
  it("KEEPS a target year in the marker's own clause (no boundary between)", () => {
    // 'completed in 2024' is the marker's complement, NOT an aside
    expect(governedYears("It is expected to be completed in 2024", "is expected to", [2024])).toEqual([2024]);
  });
  it("KEEPS the mixed case's real target, dropping the incidental", () => {
    // "the IRDS, updated in 2019, is expected to ship in 2026" → drop 2019, keep 2026
    expect(
      governedYears("the IRDS, updated in 2019, is expected to ship in 2026", "is expected to", [2019, 2026])
    ).toEqual([2026]);
  });
  it("KEEPS a leading-dateline year eligible (deferred to suppress Rule 1, §2.2)", () => {
    // 2015 stays eligible so detect picks min(2015,2020)=2015 and Rule 1 suppresses as today
    expect(
      governedYears("In 2015, X is expected to deliver in 2020", "is expected to", [2015, 2020])
    ).toEqual([2015, 2020]);
  });
  it("KEEPS a forward 'updated' target (the participle as the marker's complement, no boundary)", () => {
    // 'updated' is in the aside-participle list; the CLAUSE_BOUNDARY guard keeps its
    // forward-target form ("expected to be updated in 2027") eligible.
    expect(governedYears("the spec is expected to be updated in 2027", "is expected to", [2027])).toEqual([2027]);
  });
  it("locates the marker by word boundary, not substring (no 'will' inside 'willing')", () => {
    // The real marker 'will' governs 2024 (no boundary between); the earlier 'willing'
    // must not be mistaken for the marker and shift markerIndex into the wrong clause.
    expect(
      governedYears("Though willing to wait, it will be completed in 2024", "will", [2024])
    ).toEqual([2024]);
  });
});

describe("governedYears — noun-modifier", () => {
  it("DROPS 'the <year> <noun>' label", () => {
    expect(governedYears("the 2021 update of the IRDS will ship", "will", [2021])).toEqual([]);
  });
  it("DROPS '<year> <Noun>' attributive label", () => {
    expect(governedYears("the 2024 Update is expected to add features", "is expected to", [2024])).toEqual([]);
  });
  it("DROPS a 'prep the <year> <noun>' label in a leading aside before the marker (during the <year> event)", () => {
    // optimus_robot real FP: "during the 2021 AI Day event, Optimus will be ..." — the
    // year labels the event in a leading aside; 'will' is after the year past a comma boundary.
    const text = "According to the presentation made during the 2021 AI Day event, Optimus will be controlled by AI.";
    expect(governedYears(text, "will", [2021])).toEqual([]);
  });
  it("DROPS a 'During the <year> <noun>' leading-aside label (marker after, boundary between)", () => {
    // nancy_grace real FP: "During the 2025 federal government shutdown, ... not expected to impact missions".
    const text =
      "During the 2025 federal government shutdown, the center began closing buildings, which is not expected to impact missions.";
    expect(governedYears(text, "expected to", [2025])).toEqual([]);
  });
  it("DROPS a 'prep the <year> <noun> of …' document-version label before the marker", () => {
    // 3_nm_process real FP: "contained in the 2021 update of the IRDS ... is expected to have ...".
    const text =
      "According to the projections contained in the 2021 update of the IRDS, a node is expected to have a 48 nm pitch.";
    expect(governedYears(text, "is expected to", [2021])).toEqual([]);
  });
  it("DROPS a 'prep the <year> <ProperNoun> by-election' label before the marker", () => {
    // high_speed_2 real FP: "a cited factor in the 2021 Chesham and Amersham by-election ... that was planned to ...".
    const text =
      "Issues were a cited factor in the 2021 Chesham and Amersham by-election, resulting in the line that was planned to go through.";
    expect(governedYears(text, "planned to", [2021])).toEqual([]);
  });
  it("DROPS a possessive-led '<year> <noun>' label before the marker (Science's 2020 survey)", () => {
    // spacex_starship real FP: "Science's 2020 survey recommended ...; the observatory will search ...".
    const text =
      "The National Academies of Science's 2020 survey recommended the observatory; the observatory will search for life.";
    expect(governedYears(text, "will", [2020])).toEqual([]);
  });
  it("KEEPS a target year after a forward preposition", () => {
    expect(governedYears("production is expected to begin in 2024", "is expected to", [2024])).toEqual([2024]);
  });
  it("KEEPS a forward target preposition that leads a determiner+noun (in 2024 production)", () => {
    // "in 2024 production" — 'in' makes 2024 a temporal target even though a noun follows.
    expect(governedYears("output is expected to ramp in 2024 production lines", "is expected to", [2024])).toEqual([
      2024,
    ]);
  });
  it("KEEPS a forward target preposition that leads a determiner-led noun (in 2024 the program)", () => {
    expect(governedYears("is expected to launch in 2024 the program will be live", "is expected to", [2024])).toEqual([
      2024,
    ]);
  });
  it("KEEPS a temporal-horizon year (prep + determiner + noun): 'a boost in the 2022 midterm elections'", () => {
    // README over-drop KEEP: 2022 is the WHEN of the expectation, not a version label.
    const text =
      "the new reality was expected to give the president and his party a boost in the 2022 midterm elections.";
    expect(governedYears(text, "expected to", [2022])).toContain(2022);
  });
  it("KEEPS a temporal-horizon year (prep + determiner + noun): 'not be felt before the 2024 election'", () => {
    // README over-drop KEEP: 2024 is the election year (temporal target), not a label.
    const text =
      "the benefits of the act will likely not be felt before the 2024 election, but the act is a great strategy.";
    expect(governedYears(text, "will", [2024])).toContain(2024);
  });
  it("KEEPS a leading deadline-frame year with the marker AFTER it (By the 2024 election, ... will pass)", () => {
    // 'by|before|until the <year> <event>' points the claim AT that year (a deadline target),
    // so the year is kept regardless of marker position — unlike a background 'during|in the <year>' frame.
    expect(governedYears("By the 2024 election, the bill will pass", "will", [2024])).toContain(2024);
    expect(governedYears("Until the 2023 review concludes, the program will continue", "will", [2023])).toContain(2023);
  });
  it("still DROPS a leading BACKGROUND-frame year (During the 2025 shutdown, ... expected to)", () => {
    // during/in/after frame background context, not a deadline the claim targets → dropped.
    expect(
      governedYears("During the 2025 government shutdown, services are expected to resume", "expected to", [2025])
    ).toEqual([]);
  });
  it("KEEPS a bare temporal-frame year before a proper-noun subject, marker after (by 2023 SpaceX will fly)", () => {
    // A 'prep <year>' frame (NO determiner) is a temporal window, not a label, even when a
    // proper-noun SUBJECT follows the year and the marker comes after it.
    expect(governedYears("It was announced that by 2023 SpaceX will fly the rocket", "will", [2023])).toEqual([2023]);
  });
  it("KEEPS a bare temporal-frame year before a proper-noun subject (after 2022 Boeing will deliver)", () => {
    expect(governedYears("Officials said that after 2022 Boeing will deliver the jets", "will", [2022])).toEqual([2022]);
  });
  it("KEEPS a bare temporal-frame year before a proper-noun subject (in 2024 NASA will launch)", () => {
    expect(governedYears("The agency confirmed that in 2024 NASA will launch the telescope", "will", [2024])).toEqual([
      2024,
    ]);
  });
});

describe("governedYears — named-entity", () => {
  it("DROPS '<ProperNoun> <year>' where the proper noun is an acronym/product name (CES 2025)", () => {
    expect(governedYears("announced at CES 2025 that it will ship", "will", [2025])).toEqual([]);
  });
  it("DROPS '<ProperNoun> <year>' where the proper noun is an all-caps abbreviation (MSPO 2024)", () => {
    expect(governedYears("At the MSPO 2024 defense expo, the frigates will be fitted", "will", [2024])).toEqual([]);
  });
  it("DROPS '<ProperNoun> <year>' where the proper noun is a mixed-case code (PzH 2000)", () => {
    // PzH 2000 — "PzH" is uppercase-leading mixed-case
    expect(governedYears("The MLU variant is the PzH 2000 A5, expected to be ready by 2028", "expected to", [2000])).toEqual([]);
  });
  it("does NOT treat a month name as a named entity (March 2013 is a date)", () => {
    expect(governedYears("delivery is expected to slip to March 2013", "is expected to", [2013])).toEqual([2013]);
  });
  it("KEEPS a forward target year after a forward preposition even if a proper noun is nearby (in 2024)", () => {
    // "Boeing is expected to deliver in 2024" — 'in' makes 2024 a temporal target
    expect(governedYears("Boeing is expected to deliver in 2024", "is expected to", [2024])).toEqual([2024]);
  });
  it("KEEPS a bare-frame year preceded by a preposition, no proper noun immediately before (by 2023 SpaceX)", () => {
    // 'by 2023' — no proper noun immediately before the year, it's a temporal frame
    expect(governedYears("by 2023 SpaceX will fly the rocket", "will", [2023])).toEqual([2023]);
  });
  it("KEEPS a sentence-initial temporal-preposition year even when capitalized ('After 2020, the Army planned')", () => {
    // 'After' is a temporal preposition that happens to be sentence-initial (capital A);
    // it is NOT a proper-noun entity label — 2020 is the marker's temporal target frame.
    expect(governedYears("After 2020, the Army planned to buy another 2,618 vehicles.", "planned to", [2020])).toEqual([2020]);
  });
  it("KEEPS a year in the marker's complement clause even when an abbreviation precedes it ('FY 2022' with marker before year)", () => {
    // 'FY 2022' in 'The Navy will request FY 2022 funding' — the marker 'will' precedes 2022
    // in its own clause; the year is the marker's temporal target, not just a label.
    expect(governedYears("The Navy will request FY 2022 funding to replace the AGS turrets.", "will", [2022])).toEqual([2022]);
  });
  it("KEEPS a sentence-initial 'From <year>' range start ('From 2015 to 2022, … will be manufactured')", () => {
    // 'From' is a sentence-initial preposition, not a proper-noun entity name;
    // 2015 is a range-start temporal frame, not a named-entity label.
    expect(governedYears("From 2015 to 2022, 24 units will be manufactured in South Korea.", "will", [2015, 2022])).toContain(2015);
  });
});

describe("governedYears — real mixed cases (target governed across an incidental, det3 README)", () => {
  // These three real fixture sentences carry an incidental earliest year AND a real
  // later target the marker governs. The cross-clause discriminator (and the later
  // task discriminators) must NEVER drop the governed target. At this task stage
  // some incidentals (range/parenthetical) are dropped by later tasks, so assert
  // only that the governed target year survives (.toContain).
  it("m109 howitzer — keeps the 1991 target governed by 'plans to' (field the weapon in 1991)", () => {
    const text =
      "Developed from 1984, it was adopted in 1990 with original plans to field the weapon in 1991 later slipping to 1992 and finally to 1993.";
    expect(governedYears(text, "plans to", [1984, 1990, 1991, 1992, 1993])).toContain(1991);
  });
  it("high_speed_2 — keeps the 2025 target governed by 'expected to' across an em-dash range aside", () => {
    const text =
      "The paper noted that railway passenger numbers had been growing significantly in recent years—doubling from 1995 to 2015 —and that the Rugby – Euston section was expected to have insufficient capacity sometime around 2025.";
    expect(governedYears(text, "expected to", [1995, 2015, 2025])).toContain(2025);
  });
  it("stuttgart_21 — keeps the 2025 target governed by 'expected to' across a leading dateline + trailing parenthetical", () => {
    const text =
      "In 2019, operations had been expected to start in December 2025, delayed from the initial estimation of 2019 (made in 2010).";
    expect(governedYears(text, "expected to", [2019, 2025, 2019, 2010])).toContain(2025);
  });
});

describe("governedYears — leading subordinate clause (§2.1 line 126)", () => {
  // Gap 3 — line 126: sentence opens with a subordinating conjunction (Though/Although/While/…),
  // the year is in the leading clause (before the first comma), and the marker appears after that
  // comma → the year is incidental to the leading clause, not the marker's target.
  it("DROPS a year inside a leading 'Though … , … scheduled to …' subordinate clause", () => {
    // "Though tunneling had still not begun by mid-2020, the tunnel was scheduled to open later."
    // 2020 is before the first comma, the marker "scheduled to" is after it — line 126 fires.
    expect(
      governedYears(
        "Though tunneling had still not begun by 2020, the tunnel was scheduled to open later.",
        "scheduled to",
        [2020]
      )
    ).toEqual([]);
  });
  it("DROPS a year inside a leading 'Although … , … expected to …' subordinate clause", () => {
    expect(
      governedYears(
        "Although construction finished in 2018, the line is expected to open next year.",
        "expected to",
        [2018]
      )
    ).toEqual([]);
  });
  it("DROPS a year inside a leading 'While … , … plans to …' subordinate clause", () => {
    expect(
      governedYears(
        "While the agency reported losses in 2017, it plans to recover.",
        "plans to",
        [2017]
      )
    ).toEqual([]);
  });

  // Gap 3 — line 126 else path: sentence opens with a subordinating conjunction and a boundary
  // exists between marker and year, but the year is NOT in the leading clause (it's in the main
  // clause after the comma) → the year IS kept as a valid target (not dropped).
  it("KEEPS a year in the main clause of a leading-subordinate sentence when geometry doesn't match (else path)", () => {
    // "Although it plans to — deliver in 2019 — the schedule is unclear."
    // marker "plans to" is at position ~11, year 2019 is at ~32, em-dash between them →
    // boundaryBetween=true, LEADING_SUBORDINATE=true, but firstComma=-1 (no comma) so
    // firstComma > occ.start is false → else path fires → year is NOT dropped.
    expect(
      governedYears(
        "Although it plans to — deliver in 2019 — the schedule is unclear.",
        "plans to",
        [2019]
      )
    ).toContain(2019);
  });
});

describe("governedYears — parenthetical / range", () => {
  it("DROPS a parenthetical year '(2003)'", () => {
    expect(governedYears("the game (2003) will get a sequel", "will", [2003])).toEqual([]);
  });
  it("DROPS a year inside an en-dash range '2024–2030'", () => {
    expect(governedYears("planned to run 2024–2030 across phases", "planned to", [2024, 2030])).toEqual([]);
  });
  it("DROPS a year in a hyphen range '2024-2030'", () => {
    expect(governedYears("projects from 2020-2025 are covered", "will", [2020, 2025])).toEqual([]);
  });
  it("DROPS a 'from <year> to <year>' range year (start)", () => {
    expect(governedYears("orbited Jupiter from 1995 to 2003 before it was decommissioned will", "will", [1995, 2003])).toEqual([]);
  });
  it("DROPS a parenthetical price-base note '(fiscal 2010 dollars)'", () => {
    expect(governedYears("will be an estimated $6.2 billion (fiscal 2010 dollars)", "will", [2010])).toEqual([]);
  });
  it("DROPS a parenthetical '(in 2012 prices)'", () => {
    expect(governedYears("the price will be adjusted to £92.50/MWh (in 2012 prices)", "will", [2012])).toEqual([]);
  });
  it("KEEPS a plain target year (not in parens, not in a range)", () => {
    expect(governedYears("planned to launch in 2024", "planned to", [2024])).toEqual([2024]);
  });
  it("KEEPS a year that is in parens but outside balanced parens before it (no open paren before)", () => {
    // "the program (now delayed) is expected to finish in 2024" — 2024 is NOT in parens
    expect(
      governedYears("the program (now delayed) is expected to finish in 2024", "is expected to", [2024])
    ).toContain(2024);
  });
  it("DROPS a year that is the endpoint of a 'between <year> and <year>' range", () => {
    // high_speed_2 real FP: station 'existed ... between 1838 and 1966; ... will be retained'
    // 1838 is below the year-regex threshold (19xx/20xx); 1966 is the only visible past year
    // and is the endpoint of an explicit 'between...and' range belonging to a different subject.
    expect(
      governedYears(
        "A station existed on the site between 1838 and 1966; the building will be retained.",
        "will",
        [1966]
      )
    ).toEqual([]);
  });
  it("KEEPS a sentence-initial 'From <year> to <year>' range (marker's temporal window)", () => {
    // k9_thunder real case: 'From 2015 to 2022, 24 units will be manufactured'
    // design §5 and README 'excluded as not-incidental' — the range IS the marker's window.
    expect(
      governedYears("From 2015 to 2022, 24 units will be manufactured in South Korea.", "will", [2015, 2022])
    ).toContain(2015);
  });
});

describe("governedYears — as-of reference date", () => {
  it("DROPS a mid-sentence as-of year: it dates the statement, never the target", () => {
    expect(
      governedYears("The final approval is still in design as of 2024, and samples will be returned", "will", [2024])
    ).toEqual([]);
    expect(
      governedYears(
        "SpaceX plans to launch satellites for Starlink, which as of early 2021 served 70 countries",
        "plans to",
        [2021]
      )
    ).toEqual([]);
  });
  it("KEEPS the target that follows an as-of date", () => {
    expect(
      governedYears("However, as of October 2024, it is scheduled for no earlier than May 2025", "scheduled for", [
        2024, 2025,
      ])
    ).toEqual([2025]);
  });
  it("KEEPS a leading as-of dateline eligible (deferred to suppress Rule 1)", () => {
    expect(governedYears("As of 2021, the ship is expected to sail in 2023", "is expected to", [2021, 2023])).toEqual([
      2021, 2023,
    ]);
  });
});

describe("governedYears — dated past event before the marker", () => {
  it("DROPS the date of a completed event that precedes the marker", () => {
    expect(
      governedYears(
        "Construction of the first vessel began on 1 October 2020, and is scheduled to enter service in 2031",
        "is scheduled to",
        [2020]
      )
    ).toEqual([]);
    expect(
      governedYears("The factory opened in April 2024 and is planned to make five satellites per day", "planned to", [
        2024,
      ])
    ).toEqual([]);
    expect(governedYears("The orbiter, launched in 2016, will operate as a relay", "will", [2016])).toEqual([]);
  });
  it("KEEPS the marker's own target when a past event is dated first", () => {
    expect(
      governedYears("Construction of unit 3 began in 2007 with its introduction scheduled for 2012", "scheduled for", [
        2007, 2012,
      ])
    ).toEqual([2012]);
  });
  it("KEEPS a forward passive before the marker ('to be launched in 2021')", () => {
    expect(
      governedYears("The probe, to be launched in 2021, will study the pole", "will", [2021])
    ).toEqual([2021]);
  });
  it("KEEPS a year that an earlier marker points at", () => {
    expect(
      governedYears(
        "The line will have opened in 2022 and is expected to reach capacity in 2035",
        "is expected to",
        [2022]
      )
    ).toEqual([2022]);
  });
  it("KEEPS an event year that follows the marker", () => {
    expect(governedYears("Boeing plans to have the line opened in 2024", "plans to", [2024])).toEqual([2024]);
  });
});

describe("governedYears — years earlier than a leading dateline", () => {
  it("DROPS a year earlier than the leading dateline, leaving the dateline to anchor", () => {
    expect(
      governedYears(
        "In December 2021, the Fluor Corporation reported that it had invested $600 million since 2011, and that NuScale was expected to go public in 2022",
        "expected to",
        [2021, 2011, 2022]
      )
    ).toEqual([2021, 2022]);
  });
  it("DROPS it when the dateline year itself is not past", () => {
    expect(
      governedYears(
        "As of February 2026, the bridge is complete, with officials stating in October 2025 that it will not open yet",
        "will",
        [2025]
      )
    ).toEqual([]);
  });
  it("KEEPS years later than the dateline", () => {
    expect(governedYears("In 2015, X is expected to deliver in 2020", "is expected to", [2015, 2020])).toEqual([
      2015, 2020,
    ]);
  });
});

describe("governedYears — non-leading full-date dateline", () => {
  it("DROPS the year of a trailing sentence that opens with a month or full date", () => {
    expect(
      governedYears("The line is expected to reach 12 km. In March 2017, work began.", "is expected to", [2017])
    ).toEqual([]);
    expect(
      governedYears("The ship will carry a 45 naval gun. On 26 March 2024, a contract was let.", "will", [2024])
    ).toEqual([]);
  });
});

describe("governedYears — date of a reported statement before the marker", () => {
  it("DROPS a date that is followed by a statement verb and then the marker", () => {
    expect(
      governedYears(
        "Speaking in the House of Lords in December 2024, the minister stated that the station will have six platforms",
        "will",
        [2024]
      )
    ).toEqual([]);
    expect(
      governedYears("A month later, in December 2025, it was announced that the design will be reused", "will", [2025])
    ).toEqual([]);
  });
  it("KEEPS the marker's own target when the statement is dated first", () => {
    expect(
      governedYears(
        "During a broadcast on October 4, 2024, ULA announced a stage, scheduled to launch in 2025",
        "scheduled to",
        [2024, 2025]
      )
    ).toEqual([2025]);
  });
  it("KEEPS a deadline frame ('by <year>') even beside a statement verb", () => {
    expect(
      governedYears("Officials said that by 2023 the company, which reported a loss, will fly", "will", [2023])
    ).toEqual([2023]);
  });
  it("KEEPS a target year beside an adjectival 'estimated'", () => {
    expect(
      governedYears("A second line, opening in 2022 at an estimated cost of $2bn, will serve the port", "will", [2022])
    ).toEqual([2022]);
  });
  it("KEEPS a year whose statement verb belongs to a separate clause", () => {
    expect(
      governedYears("The port is to open in 2022; the operator stated that it will grow", "will", [2022])
    ).toEqual([2022]);
  });
});

describe("governedYears — cost on crafted input", () => {
  it("stays fast on a very long sentence that repeats dated events and statements", () => {
    for (const unit of ["began in 2019 ", "in 2019 said "]) {
      const sentence = `Work ${unit.repeat(6000)}it will open`;
      const start = performance.now();
      expect(governedYears(sentence, "will", [2019])).toEqual([]);
      expect(performance.now() - start).toBeLessThan(2000);
    }
  });

  it("stays fast when every year reaches the clause, parenthesis and range checks", () => {
    for (const unit of ["2019 ", "(2019 ", "built in 2019 ", "from 2019 to 2019 "]) {
      const sentence = `It will open ${unit.repeat(40_000)}`;
      const start = performance.now();
      governedYears(sentence, "will", [2019]);
      expect(performance.now() - start, unit).toBeLessThan(2000);
    }
  });
});

describe("governedYears — conditional completion clause", () => {
  it("keeps the date of an event the sentence still awaits", () => {
    expect(governedYears("When completed in late 2022, the tower will be the tallest in the city.", "will", [2022])).toEqual([2022]);
    expect(governedYears("Once launched in 2021, the satellite will provide coverage.", "will", [2021])).toEqual([2021]);
    expect(governedYears("When fully opened in March 2023, the line will serve ten stations.", "will", [2023])).toEqual([2023]);
  });

  it("still drops the date of an event that a subject has completed", () => {
    expect(governedYears("When construction began in 2020, the line was expected to open later.", "expected to", [2020])).toEqual([]);
  });
});
