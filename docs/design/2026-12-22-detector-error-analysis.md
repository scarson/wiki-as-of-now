<!-- ABOUTME: Error analysis of the deterministic detector over all 136 fixtures — hand-judged precision, rules added, rules rejected. -->
<!-- ABOUTME: Includes the full before/after list of changed flags, persistence and year-rollover effects, and open questions. -->

# Detector error analysis (2026-12-22)

## 1. Result

| Measure | Before | After |
|---|---|---|
| Gold precision (32 true positives, 1 false positive) | 0.970 | 0.970 |
| Gold positives missed | 0 of 32 | 0 of 32 |
| Reachable recall, 12-article sample | 11 of 11 | 11 of 11 |
| Absolute recall, same sample | 11 of 12 | 11 of 12 |
| Precision on the same sample | 11 of 13 | 11 of 11 |
| DET-3 incidental-year set, entries wrongly flagged | 0 | 0 |
| Flags over all 136 fixtures | 231 | 204 |
| Of those, judged truly stale by hand | 121 (52%) | 144 (71%) |

The gold sets could not show this improvement. They were already at their ceiling, while about half of what the detector flagged across the fixtures was wrong. None of the 79 flags added or removed overall is a gold or labelled record.

The one gold false positive is the Fehmarn Belt bridge ("originally expected to be completed by 2018", abandoned in the next sentence). The one recall miss is SBX-1, whose claim has no year in the sentence. Neither changed.

## 2. Method

1. I listed every flag on the 136 fixtures at `asOfYear` 2026 and judged each against the [recall labeling rubric](recall-labeling-rubric.md) (stale means a forward claim, target year past, not resolved in the same or an adjacent sentence).
2. I sorted the false flags into classes and looked for the grammatical cause of each.
3. I searched unflagged sentences for forward phrases beside a past year, to find misses.
4. I tried each candidate rule on the whole corpus and read every sentence it changed. A rule was kept only if it held across several unrelated articles.
5. Each rule was built test-first in its own commit, and the diff was recorded again (§8).

No gold label was changed.

**Limits of the 52% and 71% figures.** One rater (the agent that wrote the rules) made all the judgements, unblinded, on the same corpus used to find the rules. The fixtures lean towards military, space and infrastructure articles. Expect a lower figure on unseen articles. A fresh set of articles judged by a second person would settle it.

## 3. Why flags were wrong

| Class | Before | After | Example |
|---|---|---|---|
| Resolved in an adjacent sentence | 20 | 19 | "was scheduled to touch down on … 6 September 2019." (outcome follows) |
| Resolved in the same sentence | 18 | 6 | "planned to enter service in 2011 but was delayed until October 2013" |
| Only a future target; the past year is background | 16 | 3 | "began on 1 October 2020, and is scheduled to enter service in 2031" |
| Year of a past event | 15 | 6 | "The factory opened in April 2024 and is planned to manufacture …" |
| Other incidental year | 14 | 12 | "It will retain the options offered in 2010" |
| Date of a statement | 12 | 7 | "in December 2024, … Lord Hendy stated that … will have" |
| As-of date | 7 | 0 | "which as of 2021 …" |
| History | 3 | 3 | "had anticipated … delivery of the AAAV by 1993" |
| "Plans" as a noun | 3 | 3 | "cancelled its plans to build" |
| Dateline | 2 | 1 | "Originally, in 2011, the dam was planned to be 145 m tall" |
| **Total false** | **110** | **60** | |

Most of the fixable classes share one cause. The detector takes the earliest past year that the marker might govern, and Wikipedia usually gives the background date first. The year filter in `src/detector/governs.ts` already handled some background roles; it lacked the commonest ones.

## 4. What changed

| Step | True added | False added | False dropped | True dropped | Year moved | Flags after |
|---|---|---|---|---|---|---|
| Forward passive is not past attribution | 4 | 0 | 0 | 0 | 0 | 235 |
| Hyphenated `mid-2024` dateline | 0 | 0 | 2 | 0 | 0 | 233 |
| Mid-sentence as-of date | 0 | 0 | 8 | 0 | 1 | 225 |
| Past event dated before the marker | 0 | 0 | 21 | 0 | 6 | 204 |
| Years before a dateline; dated trailing sentence | 0 | 0 | 4 | 0 | 0 | 200 |
| Dated statement before the marker | 0 | 0 | 6 | 0 | 1 | 194 |
| Setback after but/however | 0 | 0 | 9 | 0 | 0 | 185 |
| Marker `planned for` | 9 | 3 | 0 | 0 | 0 | 197 |
| Marker `expected in` | 5 | 2 | 0 | 0 | 0 | 204 |
| Markers `expects to`, `intends to`, `hopes to` | 5 | 0 | 0 | 0 | 0 | 209 |
| Aside plan with a reported setback | 0 | 0 | 5 | 0 | 0 | 204 |

"Year moved" means the sentence is still flagged but now anchored to a later year, usually the one the claim is about.

**Year filter (`governs.ts`).** These remove a year, not the sentence, so a later target still counts.
- *As-of date:* a mid-sentence "as of <date>" is never a target.
- *Past event before the marker:* `began`, `opened`, `launched`, `completed` and similar, then "in/on/by <date>", ahead of the first marker. "To be launched in 2021" is excluded because it is a forward passive.
- *Statement before the marker:* "in/on <date> … announced/stated/said …" then the marker. "By <year>" is not covered, since it is often a deadline.
- *Years before a leading dateline:* "In December 2021, … had invested since 2011 …" was anchored to 2011, which let it slip past the dateline rule. The bug hunt reported this one (DIFF-18, "an earlier incidental year defeats dateline suppression"). The dateline that opens a trailing sentence now also accepts a month or full date.

**Suppression (`suppress.ts`, `score.ts`).**
- *A fired rule is now a veto.* It used to subtract 100 from a score that grows with the claim's age, so suppressed narration about years up to 1927 was still flagged, and the cutoff moved each January. The bug hunt reported this one (H06, "historical narration about years up to 1927 is flagged as stale"). No fixture sentence is old enough to be affected.
- *Rule 4 (attribution)* no longer reads "to be released in 2018" as a past release.
- *Rule 5 (reported setback)* covers a delay or cancellation told in the same sentence, either after "but/however" or as the main clause of an aside plan ("Originally planned to open in 2018, the project was repeatedly delayed"). Hypothetical setbacks ("but could be delayed") do not count, and neither does a setback followed by a revised date that has passed as well ("was delayed and is now expected to open in 2022").

**Lexicon (`markers.ts`).** `planned for`, `expected in`, `expects to`, `intends to`, `hopes to`.

**Mistakes caught on the way.**
- Rule 5 first searched the whole sentence for a marker. Once `intends to` was a marker, that suppressed a gold positive (Dark Eagle), because the setback concerned a different semicolon clause. The rule now looks only at the clause it contrasts with.
- The first version of the event and statement rules searched all the text before every year. An 80 KB crafted sentence took 7.7 s against 0.2 s before, breaking SAFE-1 (scans of untrusted input must be linear). They now read a fixed window, and a test guards the cost.

## 5. Considered and rejected

| Idea | Evidence | Why not |
|---|---|---|
| Treat `released/awarded/issued/signed/approved in <year>` as past events | 2 sentences surfaced (EFV 2003, FARA 2023) | I judged both stale, but both are gold negatives. Gold precision would fall to 0.914. This needs a labelling decision (§7), not a rule |
| `slated to` | 2 true, 2 false, 1 unclear | No better than the detector's average, and `is slated to` is already present |
| `set to` | 4 true, 2 false | Many unrelated meanings outside this corpus |
| `slated for`, `targeted for` | 1 true 1 false; 3 true 3 false | Even odds |
| `projected to`, `due in/by/to`, `was to be`, `set for` | Mostly costs and narration | Low yield |
| Bare `would` | About 5 of 49 sampled were stale | Roughly 10% precision |
| Drop earlier years when a future year follows the marker | 2 more false dropped, 1 true lost | Loses real claims |
| Ignore "its plans to", "original plans to" | 3 false in 3 articles | "Reiterated its plans to open by 2022" is a real claim |
| Look at the next sentence for a resolution | Up to 19 false flags | It also hits a gold positive (§7) |
| Recover the later target after a leading dateline | Read 173 suppressed sentences | Confirms the earlier NO-GO in [the precision methodology](detector-precision-methodology.md) §9: nearly all are narration |

What remains is mostly outcomes in a neighbouring sentence, and incidental years with no shared shape. More sentence-level rules would fit these fixtures rather than the language, so I stopped here.

## 6. Version, stored data, and the new year

**Version.** `DETECTOR_VERSION` (in `src/detector/detect.ts`) is now `1.1.0`. It is only a provenance stamp on stored candidates and lookup audit entries. Nothing compares it, so:
- Rows stamped `1.0.0` stay until their page is looked up again. Until then the overnight seeder can still spend research on flags this version would drop.
- A research pack is keyed partly by the claim's year. Where a year moved, the old pack no longer matches the claim, and it would be researched again. That is 7 of the 231 original flags in this corpus.

**Year rollover.** The detector never reads the clock. `src/ingest/lookup.ts` passes the current UTC year. The whole Node test suite also passes with the date faked to February 2027. In January, claims about 2026 become eligible: flags on these fixtures rise from 204 to 236, which is the intended behaviour. Gold precision and recall at 2027 are the same as at 2026. One entry of the DET-3 set does become flagged at 2027: the Gateway Program sentence "Though tunneling had still not begun by mid-2025, … work was scheduled to begin in mid-2026". Its 2026 target will then be past, so the flag is correct. The test passes 2026 explicitly, so it does not fail in January.

**Granularity.** Only years are compared. A launch planned for March 2026 is overdue today but is not flagged until 1 January 2027.

## 7. Questions for the owner

1. **Outdated status statements.** "As of 2021, the line carries …" is not a forward claim, so the rubric excludes it, and this change removes the few that were flagged by accident. The [design spec](WikiAsOfNow_design_spec.md) §9.3 lists such phrases as a possible future class. Is it wanted?
2. **Outcomes in the next sentence.** This is the largest remaining error class (19 of 60). The rubric says an adjacent resolution makes a claim not stale, yet the gold set labels K9 Thunder's "manufacturing will start in 2022" stale although the next sentence says the introduction was delayed. Which is right? A rule can follow once that is settled.
3. **Two gold negatives.** Expeditionary Fighting Vehicle ("expected to be completed by October 2003") and Future Attack Reconnaissance Aircraft ("two flying prototype designs by 2023, which will compete") look stale under the rubric. Should they be reviewed?
4. **Months.** Should the detector use the month when the sentence gives one?
5. **Stored flags.** Should pages with `1.0.0` rows be looked up again before the seeder spends more on them?

**Still uncertain.** The verb lists are closed sets chosen from this corpus, so other registers will use verbs they lack. `intends to` and `hopes to` rest on one sentence each; I kept them because they complete the `plans to`/`aims to` family. One added flag (MQ-25, "contracts were issued in 2016, with a formal RFP expected in 2017") is stale but anchored to 2016 instead of 2017.

## 8. Every changed flag

`page#section.sentence` counts from zero. A step that adds a flag and a later step that drops it both appear.

### Forward passive is not past attribution

| Change | Sentence | Year | Stale? | Text |
|---|---|---|---|---|
| added | `amphibious_combat_vehicle#9.3` | 2018 | stale | A winner is planned to be selected in 2018 to build 204 vehicles, with the first entering service in 2020 and all delivered by 2023. |
| added | `bell_v-280_valor#1.3` | 2013 | stale | JMR-TD contracts were expected to be awarded in September 2013, with flights scheduled for 2017. |
| added | `future_vertical_lift#12.3` | 2013 | stale | JMR-TD contracts were expected to be awarded in September 2013, with flights scheduled for 2017. |
| added | `honolulu_rail_transit#18.13` | 2024 | stale | It was expected that this contract will be awarded and subsequently, construction will begin for the six stations and guideway in August 2024. |

### Hyphenated `mid-2024` dateline

| Change | Sentence | Year | Stale? | Text |
|---|---|---|---|---|
| dropped | `gateway_program_northeast_corridor#22.31` | 2024 | no: dateline | By mid-2024, the first tunnel boring machine was scheduled to begin digging in late 2024 or early 2025, while a second TBM was to begin digging in 2026. |
| dropped | `square_kilometre_array#1.20` | 2019 | no: only a future target | By mid-2019, the start of scientific observations were expected to start no earlier than 2027. |

### Mid-sentence as-of date

| Change | Sentence | Year | Stale? | Text |
|---|---|---|---|---|
| dropped | `brightline_west#5.3` | 2025 | no: only a future target | However, as of October 2025, the major construction for the rail line is expected to begin in April 2026. |
| dropped | `brightline_west#5.6` | 2025 | no: only a future target | However, as of April 2025, officials now anticipate the line will begin service September 2029, too late for the Olympics. |
| dropped | `california_high-speed_rail#7.3` | 2024 | no: as-of date | The corridor from San Jose to Gilroy will also require electrification; as of February 2024, the Authority was still in negotiations with Union Pacific Railroad over proposed alterations to  … |
| dropped | `gaganyaan#4.5` | 2021 | no: as-of date | Hydrazine was planned to be replaced with green propellant on Gaganyaan missions, for which the Liquid Propulsion Systems Centre (LPSC) was already working on a monopropellant blended formul … |
| dropped | `gaganyaan#9.7` | 2025 | no: as-of date | It will use an unified bipropellant system consisting of MON-3 and Monomethylhydrazine as oxidizer and fuel, having five main engines derived from ISRO's liquid apogee motor with 440 N thrus … |
| dropped | `mars_sample_return#0.5` | 2024 | no: as-of date | Although NASA and ESA's plans to return the samples to Earth are still in the design stage as of 2024, samples have been gathered on Mars by the Perseverance rover. |
| dropped | `spacex_starship#35.0` | 2021 | no: as-of date | SpaceX plans to use Starship to launch the second generation of satellites for SpaceX's Starlink system, which as of 2021 delivered high-speed internet to over 70 countries. |
| dropped | `spacex_starship#44.6` | 2021 | no: as-of date | In the future, a nearby factory, which as of September 2021 was under construction, will make the new generation of sea-level Raptors while SpaceX's headquarters in California will continue  … |
| moved | `dream_chaser#14.9` | 2024 to 2025 | no: resolved in sentence | The launch has been further delayed; as of October 2024, it is scheduled for no earlier than May 2025, and as of February 2026, the mission is targeted to launch in late 2026. |

### Past event dated before the marker

| Change | Sentence | Year | Stale? | Text |
|---|---|---|---|---|
| dropped | `amphibious_combat_vehicle#7.6` | 2013 | no: past event year | Work concluded by May 2013 and will be used to refine requirements for effective protection against under-vehicle threats. |
| dropped | `brightline_west#12.11` | 2024 | no: past event year | The Horseheads facility, which opened in late 2024, will serve as Siemens Mobility's North American high-speed rail assembly hub, producing Brightline West's carshells, final train integrati … |
| dropped | `brightline_west#2.1` | 2024 | no: only a future target | After some delays, groundbreaking began on April 22, 2024 with service expected to start in late 2029. |
| dropped | `columbia-class_submarine#0.1` | 2020 | no: only a future target | Construction of the first vessel began on 1 October 2020, and is scheduled to enter service in 2031. |
| dropped | `europa_clipper#0.1` | 2024 | no: only a future target | Launched by a Falcon Heavy on October 14, 2024, the probe is planned to enter Jupiter orbit in April 2030 and conduct a series of flybys of Europa from March 2031. |
| dropped | `europa_clipper#0.13` | 2023 | no: past event year | Europa Clipper complements the ESA's Jupiter Icy Moons Explorer, launched in 2023, which will attempt to fly past Europa twice and Callisto multiple times before moving into orbit around Gan … |
| dropped | `europa_clipper#28.0` | 2025 | no: only a future target | … the probe to slow down a little (speed reduced by 2 km/s) and modifying its orbit around the Sun such that it will allow the spacecraft to fly by Earth on December 3, 2026, gaining additiona … |
| dropped | `gateway_program_northeast_corridor#0.3` | 2023 | no: only a future target | … ulatory approval for the biggest component, the new Hudson River tunnel, which began construction in 2023 and is scheduled to open in 2035, with rehabilitation of the old tunnels to follow b … |
| dropped | `honolulu_rail_transit#16.9` | 2014 | no: past event year | Casting of the box girder segments began in 2014 at a rate of 13 segments per day; in total, 5,238 segments will be required for the first 10 mi segment. |
| dropped | `nancy_grace_roman_space_telescope#0.0` | 2025 | no: only a future target | … man Space Telescope, Roman, or RST) is a NASA infrared space telescope that completed construction on November 25, 2025, and is scheduled to launch to a Sun–Earth L2 orbit on 30 August 2026. |
| dropped | `olkiluoto_nuclear_power_plant#8.0` | 2024 | no: resolved in adjacent sentence | The first annual maintenance outage started on 2 March 2024, and was expected to take 37 days. |
| dropped | `optionally_manned_fighting_vehicle#6.0` | 2024 | no: past event year | … neral Dynamics Land Systems and American Rheinmetall Vehicles completed their PDR in August 2024 and, after a critical design review, development of physical prototypes was planned to begin. |
| dropped | `project_kuiper#7.3` | 2024 | no: past event year | The factory in Kirkland opened in April 2024 and is planned to manufacture five satellites per day at peak capacity. |
| dropped | `rosalind_franklin_rover#0.7` | 2016 | no: past event year | The Trace Gas Orbiter (TGO), launched in 2016, will operate as the data-relay satellite of Rosalind Franklin. |
| dropped | `sizewell_c_nuclear_power_station#1.16` | 2020 | no: past event year | A consultation period began on 16 November 2020, which lasted for 30 days and which will inform all of the stakeholders in the project about the proposals. |
| dropped | `space_launch_system#21.9` | 2021 | no: incidental year | The second fire test was completed on March 18, 2021, with all four engines igniting, throttling down as expected to simulate in-flight conditions, and gimballing profiles. |
| dropped | `suburban_rail_loop#8.1` | 2022 | no: only a future target | Construction commenced in 2022 and is expected to open in 2035. |
| dropped | `suburban_rail_loop#8.3` | 2022 | no: only a future target | Construction on SRL East began in mid 2022 and the first services are scheduled to start in 2035. |
| dropped | `sydney_metro#16.2` | 2020 | no: only a future target | Construction commenced in late 2020 and was planned to be complete to coincide with the opening of the new airport in 2026 however, it is now anticipated that the new line will not be ready  … |
| dropped | `type_26_frigate#0.6` | 2015 | no: resolved in adjacent sentence | …  on 1 April 2015 and in August 2015, the first long lead time items for Type 26 were ordered, with manufacturing then expected to begin in 2016 and the first Type 26 to be delivered in 2023. |
| dropped | `viper_rover#3.0` | 2024 | no: past event year | …  Griffin lander, the VIPER program was ended in July 2024, with the then-completed but yet to be tested rover planned to be disassembled and its instruments and components reused for other l … |
| moved | `ariane_6#8.5` | 2024 to 2025 | stale | The first P160C booster casing was built in June 2024, with fuelling and static fire tests anticipated in 2025. |
| moved | `european_chips_act#8.1` | 2023 to 2025 | stale | … nism only began after the regulation entered into force in September 2023, and the relevant procurement procedure for an external contractor was not expected to be launched until early 2025. |
| moved | `flamanville_nuclear_power_plant#0.7` | 2007 to 2012 | stale | Construction of unit 3 began in 2007 with its commercial introduction scheduled for 2012. |
| moved | `m1156_precision_guidance_kit#1.3` | 2009 to 2010 | no: resolved in sentence | The system began production in 2009 and was first expected to be in service by 2010, but was ultimately fielded in spring 2013. |
| moved | `type_26_frigate#3.11` | 2015 to 2016 | stale | A 12-month demonstration phase began on 1 April 2015 and, after a 12-month extension in March 2016, was scheduled to be completed in June 2017. |
| moved | `vulcan_centaur#0.3` | 2014 to 2019 | no: resolved in sentence | … the Russian-made RD-180 engine that powered the Atlas V. The first launch of the Vulcan Centaur was initially scheduled for 2019 but faced multiple delays due to developmental challenges wit … |

### Years before a dateline; dated trailing sentence

| Change | Sentence | Year | Stale? | Text |
|---|---|---|---|---|
| dropped | `gateway_program_northeast_corridor#29.3` | 2012 | no: incidental year | The project, along with the purchase of new train sets, is expected to raise speeds on the segment to 186 mph. In September 2012, Acela test trains hit 165 mph over the segment. |
| dropped | `gordie_howe_international_bridge#6.25` | 2025 | no: as-of date | As of February 2026, major construction of the bridge has been completed, with officials stating in October 2025 that it will not be open to traffic until "early 2026". |
| dropped | `nuscale_power#3.0` | 2011 | no: resolved in adjacent sentence | … 021, the Fluor Corporation reported that it had invested over $600 million in NuScale since 2011, and that NuScale was expected to go public in 2022 with Fluor owning about 60% of the stock. |
| dropped | `type_26_frigate#10.19` | 2024 | no: date of a statement | Instead of the RN's current 4.5-inch Mark 8 naval gun, the Global Combat Ship will be equipped with a NATO-standard BAE 5-inch, 62-calibre Mark 45 naval gun. Smaller guns include two Phalanx … |

### Dated statement before the marker

| Change | Sentence | Year | Stale? | Text |
|---|---|---|---|---|
| dropped | `agm-183_arrw#0.2` | 2023 | no: only a future target | … unced cancellations and resumptions of development, development has quietly continued and in 2025 the Air Force announced plans to fund ARRW in FY 2026, with the intent to begin procurement. |
| dropped | `chips_and_science_act#10.1` | 2023 | no: date of a statement | … rators to use Project Labor Agreements for facilitating union negotiations during construction, outline their plans to curtail stock buybacks, share excess profits with the federal governmen … |
| dropped | `constellation-class_frigate#0.7` | 2025 | no: date of a statement | A month later, in December 2025, it was announced that the design of the National Security Cutter will serve as basis of a new US Navy frigate program that is named FF(X). |
| dropped | `high_speed_2#28.0` | 2024 | no: date of a statement | Speaking in the House of Lords in December 2024, Rail Minister Lord Hendy stated that HS2 services had not been determined or finalised and that Euston Station will have six HS2 platforms. |
| dropped | `integrated_visual_augmentation_system#0.6` | 2025 | no: date of a statement | …  was the sole developer, but in February 2025 it announced that it would partner with Anduril Industries, who will "assume oversight of production, future development of hardware and softwar … |
| dropped | `spacex_starship#11.1` | 2012 | no: date of a statement | Later in 2012, Elon Musk first publicly announced plans to develop a rocket surpassing the capabilities of Space X's existing Falcon 9. |
| moved | `vulcan_centaur#16.0` | 2024 to 2025 | stale | During the Vulcan Cert-2 mission broadcast on October 4, 2024, ULA announced plans to develop a "LEO Optimized Centaur", scheduled to launch aboard a Vulcan in 2025. |

### Setback after but/however

| Change | Sentence | Year | Stale? | Text |
|---|---|---|---|---|
| dropped | `archer_artillery_system#1.13` | 2011 | no: resolved in sentence | Archer was planned to enter service in 2011 but was delayed until October 2013. |
| dropped | `artemis_program#8.0` | 2016 | no: resolved in sentence | Artemis I was originally scheduled for late 2016, and as delays accrued, eventually for late 2021, but the launch date was then pushed back to August 29, 2022. |
| dropped | `comac_c919#4.1` | 2014 | no: resolved in sentence | The first prototype was expected to complete final assembly in 2014 and perform its first flight in 2015; however, delivery was delayed again until 2018 due to technical difficulties and sup … |
| dropped | `gateway_program_northeast_corridor#18.7` | 2010 | no: resolved in sentence | Construction on the new bridges had originally been scheduled to begin in 2010 and complete in 2017, but the project encountered numerous delays and was reduced to a single two-track bridge  … |
| dropped | `honolulu_rail_transit#6.0` | 2009 | no: resolved in sentence | Construction on the rail line was originally scheduled to begin in December 2009 but did not occur due to delays in the project review process and in obtaining federal approval of the enviro … |
| dropped | `iter#5.1` | 2023 | no: resolved in sentence | First plasma was scheduled for late 2025, however delays were acknowledged in 2023 which would impact this target. |
| dropped | `littoral_combat_ship#4.7` | 2022 | no: resolved in sentence | The VDS was originally planned to be the Raytheon AN/SQS-62, but the Navy canceled it in 2022, citing high risk, instead choosing the Thales CAPTAS-4 in 2023. |
| dropped | `spacex_starship#26.0` | 2025 | no: resolved in sentence | Starship's tenth flight test was scheduled for August 24, 2025, but was scrubbed shortly before liftoff. |
| dropped | `vulcan_centaur#0.3` | 2019 | no: resolved in sentence | … the Russian-made RD-180 engine that powered the Atlas V. The first launch of the Vulcan Centaur was initially scheduled for 2019 but faced multiple delays due to developmental challenges wit … |

### Marker `planned for`

| Change | Sentence | Year | Stale? | Text |
|---|---|---|---|---|
| added | `an_spy-6#1.8` | 2021 | stale | Testing is planned for 2021 and Initial operating capability is planned for March 2023. |
| added | `boeing_777x#7.25` | 2020 | stale | First deliveries are planned for May 2020 while the first production wing spar was going to be loaded in early December. |
| added | `boeing_new_midsize_airplane#4.13` | 2025 | stale | With the NMA planned for introduction no earlier than 2025, and the 787 being much larger, Boeing could conceivably restart passenger 767-300ER production to bridge the gap, with potential d … |
| added | `crossrail#31.6` | 2015 | stale | It is planned for the franchise to run for eight years from May 2015, taking over control of Shenfield metro services from Abellio Greater Anglia in May 2015, and Reading / Heathrow services … |
| added | `general_atomics_mq-1c_gray_eagle#7.10` | 2013 | stale | Full-rate production was planned for April 2013, with follow-on operational testing in 2015 using a new ground station in common with the RQ-7 Shadow. |
| added | `littoral_combat_ship#4.4` | 2016 | stale | As of, deployment of the ASW module was planned for 2016, with the 2013 sequestration cuts potentially pushing it back to 2017. |
| added | `m109_howitzer#26.16` | 2017 | stale | A Full-Rate Production (FRP) decision was planned for February 2017. |
| added | `mars_sample_return#3.6` | 1979 | no: cancelled in sentence | Another sample-return mission, Mars 5M (Mars-79), planned for 1979, was cancelled due to complexity and technical problems. |
| added | `olkiluoto_nuclear_power_plant#2.3` | 2010 | no: delay in next sentence | Construction started in 2005, and the start of commercial operation was planned for 2010. |
| added | `space_launch_system#22.0` | 2016 | no: slip in sentence | Originally planned for late 2016, the uncrewed first flight of SLS slipped more than twenty-six times and almost six years. |
| added | `xm7_rifle#1.6` | 2023 | stale | The first batch of 25 XM7 rifles and 15 XM250 light machine guns were planned for delivery in late 2023. |
| added | `zumwalt-class_destroyer#3.13` | 2016 | stale | The Navy planned for Zumwalt to reach initial operating capability (IOC) in 2016. |

### Marker `expected in`

| Change | Sentence | Year | Stale? | Text |
|---|---|---|---|---|
| added | `boeing_777x#21.6` | 2019 | no: 2019 is the date of the decision | … MAX groundings and the delayed first flight of the 777-9, in 2019 Boeing pushed back design and development of the 777-8 until at least 2021, for first deliveries expected in 2023 or beyond. |
| added | `boeing_777x#7.10` | 2018 | stale | The flight-test engines were to be shipped later in 2018, before the year-end roll out and first flight expected in February 2019. |
| added | `boeing_insitu_rq-21_blackjack#1.5` | 2013 | stale | At the current testing rate, Initial Operational Capability (IOC) was expected in 2013. |
| added | `boeing_mq-25_stingray#2.7` | 2016 | stale, but the right anchor is 2017 | Four development contracts were issued in 2016, with a formal RFP expected in 2017, with operational status in the early to mid-2020s. |
| added | `hinkley_point_c#0.5` | 2025 | no: delay in next sentence | When construction began in March 2017 completion was expected in 2025. |
| added | `k9_thunder#37.16` | 2022 | stale | The production of the first K9A1EGY was expected in Q4 2022, with armor steel provided by Bisalloy Steels. |
| added | `rivian#14.6` | 2022 | stale | However, by October, none had yet been installed as the contract was still making its way through state government bureaucracy with first installations expected in early 2022. |

### Markers `expects to`, `intends to`, `hopes to`

| Change | Sentence | Year | Stale? | Text |
|---|---|---|---|---|
| added | `an_spy-6#1.2` | 2016 | stale | The Navy hopes to place AMDR on Flight III Arleigh Burke-class destroyers, possibly beginning in 2016. |
| added | `boeing_777x#8.9` | 2020 | stale | The company continued to target first deliveries in 2020, though it intends to boost production of current-generation 777 freighters in 2020. |
| added | `california_high-speed_rail#8.6` | 2024 | stale | The Authority expects to start design work on this section in 2024, and begin pre-construction work such as land acquisition in about 2026–2028, funds permitting. |
| added | `joint_light_tactical_vehicle#0.11` | 2025 | stale | Oshkosh expects to produce JLTVs into early 2025 and retains the right to produce JLTVs for direct commercial sale. |
| added | `joint_light_tactical_vehicle#6.10` | 2025 | stale | Oshkosh expects to produce JLTVs into early 2025. |

### Aside plan with a reported setback

| Change | Sentence | Year | Stale? | Text |
|---|---|---|---|---|
| dropped | `artemis_program#1.8` | 2016 | no: resolved in sentence | Orion's first launch on SLS, originally scheduled for 2016, was delayed repeatedly and ultimately flew on November 16, 2022, as Artemis I, carrying mannequins and robotic payloads. |
| dropped | `boeing_777x#7.9` | 2018 | no: resolved in sentence | Scheduled for the start of 2018, the GE9X first flight has been delayed by the variable stator vane actuator arms redesign but the slip should not change the engine certification schedule or … |
| dropped | `crossrail#0.13` | 2018 | no: resolved in sentence | Originally planned to open in 2018, the project was repeatedly delayed, including several months caused by the COVID-19 pandemic. |
| dropped | `mars_sample_return#3.6` | 1979 | no: cancelled in sentence | Another sample-return mission, Mars 5M (Mars-79), planned for 1979, was cancelled due to complexity and technical problems. |
| dropped | `space_launch_system#22.0` | 2016 | no: slip in sentence | Originally planned for late 2016, the uncrewed first flight of SLS slipped more than twenty-six times and almost six years. |
