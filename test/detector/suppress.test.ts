// ABOUTME: Tests for negative-pattern suppression — rules that reduce false positives
// ABOUTME: in stale-claim detection (historical narration, quotations, resolved claims).
import { describe, it, expect } from "vitest";
import { suppressionScore } from "../../src/detector/suppress";

describe("suppression", () => {
  it("suppresses historical narration framed in the past", () => {
    // "In 1944, the Army planned to..." — past-framed, not an unresolved expectation
    expect(suppressionScore("In 1944, the Army planned to invade.", 1944)).toBeGreaterThan(0);
  });
  it("suppresses direct quotations", () => {
    expect(suppressionScore('A spokesman said it "is expected to launch in 2017".', 2017)).toBeGreaterThan(0);
  });
  it("does not suppress a plain unresolved future-past claim", () => {
    expect(suppressionScore("The Navy plans to award a contract in 2017.", 2017)).toBe(0);
  });
  it("suppresses a month-dateline historical narration (frame year matches the claim year)", () => {
    // "In March 2013, the administration announced plans to..." — the year is the dateline of
    // a past announcement, not a forward target. Frame year 2013 == claim year 2013.
    expect(
      suppressionScore("In March 2013, the Obama administration announced plans to add 14 interceptors.", 2013)
    ).toBeGreaterThan(0);
  });
  it("suppresses a bare-year dateline regardless of the reporting verb", () => {
    // "In 2008, ... said ... will ..." — historical narration of a past statement; the old
    // verb-cue list ("planned|expected|was scheduled") missed reporting verbs like "said".
    expect(
      suppressionScore("In 2008, Rear Admiral Dwyer said these changes will make it possible.", 2008)
    ).toBeGreaterThan(0);
  });
  it("does not suppress a leading-dateline claim whose target year differs from the frame year", () => {
    // Frame year 2015 != claim year 2020 — the forward target (2020) is preserved, not narration.
    expect(
      suppressionScore("In 2015, the program was expected to deliver new radars in 2020.", 2020)
    ).toBe(0);
  });
  it("suppresses early/late qualifier datelines but not an arbitrary word before the year", () => {
    // "In early 2007" is a real dateline (qualifier) — suppress.
    expect(suppressionScore("In early 2007, the Navy plans to deploy a system.", 2007)).toBeGreaterThan(0);
    // "In the 2008 budget" is a budget-year reference, NOT a dateline — the forward claim
    // ("plans to procure") must survive. The month slot must not match the filler word "the".
    expect(suppressionScore("In the 2008 budget, the Navy plans to procure 14 ships.", 2008)).toBe(0);
  });
  it("suppresses hyphenated qualifier datelines (mid-2024)", () => {
    expect(suppressionScore("By mid-2024, the first machine was scheduled to begin digging in 2025.", 2024)).toBeGreaterThan(0);
    expect(suppressionScore("In mid-March 2019, the Army planned to downselect.", 2019)).toBeGreaterThan(0);
    // Rule 4 shares the date token: a hyphenated date still attributes the statement.
    expect(suppressionScore("The group said in mid-2022 that the rule will apply.", 2022)).toBeGreaterThan(0);
  });
  it("only treats later/subsequently/ultimately as resolution when a resolution verb follows", () => {
    // Resolution narration — the claim was resolved nearby; suppress.
    expect(suppressionScore("The merger, later completed, was expected to close in 2018.", 2018)).toBeGreaterThan(0);
    // Plain temporal "later" before a forward event is NOT resolution — must not suppress.
    expect(suppressionScore("The system will be deployed later in 2017.", 2017)).toBe(0);
  });
  it("suppresses leading 'On <full date>' historical datelines", () => {
    // The dominant FP on real articles: a sentence that OPENS with a full date narrating
    // a past event ("On <day> <month> <year>, X announced/awarded/stated ...").
    expect(suppressionScore("On 30 August 2018, the U.S. Navy announced Boeing as the winner and awarded a contract.", 2018)).toBeGreaterThan(0);
    expect(suppressionScore("On April 6, 2009, the Secretary of Defense announced plans to cut spending.", 2009)).toBeGreaterThan(0);
    expect(suppressionScore("On 21 October 2013, executives stated that the Army plans to downselect in 2014.", 2013)).toBeGreaterThan(0);
  });
  it("does not suppress a forward claim that begins with its subject rather than a date", () => {
    expect(suppressionScore("Testing of the vehicle is expected to begin in 2020.", 2020)).toBe(0);
    expect(suppressionScore("The Army plans to buy 133 vehicles starting in 2014.", 2014)).toBe(0);
  });
  it("suppresses mid-sentence attribution: a reporting/event verb dated to the claim year", () => {
    // The claim is reported content dated to a past event — the article narrates what was
    // announced/reported AT that time, it does not assert the forward claim directly.
    expect(suppressionScore("The Indian Army first announced plans to acquire 145 M777s for $400 million in January 2010.", 2010)).toBeGreaterThan(0);
    expect(suppressionScore("Reuters reported on 1 June 2022 that the administration plans to sell four drones.", 2022)).toBeGreaterThan(0);
    expect(suppressionScore("The US Army released a draft solicitation on June 22, 2018 for proposals.", 2018)).toBeGreaterThan(0);
  });
  it("does not treat a directly-asserted forward target as attribution", () => {
    // No reporting/event verb precedes the target year — the forward "in 2019" is the claim,
    // not a dateline. ("signed" appears only AFTER the year, so the verb-then-date shape fails.)
    expect(suppressionScore("The radar will be delivered in 2019, years after the contract was signed.", 2019)).toBe(0);
  });
  it("does not read a forward passive (a verb that is itself the claim) as attribution", () => {
    // "to be selected in 2018" / "will be awarded ... in August 2024" ARE the forward claim:
    // the year is the target of the event, not the date of a past announcement.
    expect(suppressionScore("A winner is planned to be selected in 2018 to build 204 vehicles.", 2018)).toBe(0);
    expect(suppressionScore("The contracts were expected to be awarded in September 2013.", 2013)).toBe(0);
    expect(suppressionScore("It was expected that the contract will be formally signed in August 2024.", 2024)).toBe(0);
    // A completed passive still dates a past event.
    expect(suppressionScore("The plan was approved in 2015 and will be funded by tolls.", 2015)).toBeGreaterThan(0);
    // A past verb elsewhere in the sentence still attributes, even beside a forward passive.
    expect(suppressionScore("Reuters reported in 2022 that the ship is to be ordered and will be large.", 2022)).toBeGreaterThan(0);
  });
  it("suppresses a claim the same sentence says was delayed or cancelled", () => {
    expect(suppressionScore("Archer was planned to enter service in 2011 but was delayed until October 2013.", 2011)).toBeGreaterThan(0);
    expect(suppressionScore("The prototype was expected to fly in 2015; however, delivery was delayed again until 2018.", 2015)).toBeGreaterThan(0);
    expect(suppressionScore("The launch was scheduled for August 24, 2025, but was scrubbed shortly before liftoff.", 2025)).toBeGreaterThan(0);
    expect(suppressionScore("The module was planned to be the SQS-62, but the Navy canceled it in 2022.", 2022)).toBeGreaterThan(0);
    expect(suppressionScore("The first launch was initially scheduled for 2019 but faced multiple delays.", 2019)).toBeGreaterThan(0);
  });
  it("suppresses a plan stated as an aside to a clause that reports its delay or cancellation", () => {
    expect(suppressionScore("Originally planned to open in 2018, the project was repeatedly delayed.", 2018)).toBeGreaterThan(0);
    expect(suppressionScore("The first launch, originally scheduled for 2016, was delayed repeatedly.", 2016)).toBeGreaterThan(0);
    expect(suppressionScore("Another mission, planned for 1979, was cancelled due to complexity.", 1979)).toBeGreaterThan(0);
    expect(suppressionScore("Originally planned for late 2016, the first flight slipped many times.", 2016)).toBeGreaterThan(0);
  });
  it("does not suppress an aside plan whose main clause reports something else", () => {
    // Starting work is not an outcome of the opening claim.
    expect(suppressionScore("The line, expected to open in 2022, began construction with one crew.", 2022)).toBe(0);
    expect(suppressionScore("The line, expected to open in 2022, could be delayed.", 2022)).toBe(0);
    // A finite claim followed by a delay to something else.
    expect(suppressionScore("The line is expected to open in 2022, the branch was delayed.", 2022)).toBe(0);
  });
  it("does not suppress a claim that is live after a delay, or only at risk of one", () => {
    // The delay comes before the claim: the claim is the rescheduled, live date.
    expect(suppressionScore("The launch was delayed, but is scheduled for May 2025.", 2025)).toBe(0);
    // The delay is a possibility, not an outcome.
    expect(suppressionScore("The line is expected to open in 2022, but could be delayed.", 2022)).toBe(0);
    expect(suppressionScore("The line is expected to open in 2022, but no delays were reported.", 2022)).toBe(0);
    // "moved to" counts only for a date.
    expect(suppressionScore("The plant is expected to open in 2022, but its owner moved to Texas.", 2022)).toBe(0);
    expect(suppressionScore("A sale was planned to close in 2021 but was moved to 2022.", 2021)).toBeGreaterThan(0);
    // The setback belongs to a different semicolon clause than the claim.
    expect(
      suppressionScore("The line is expected to open in 2022; a branch was proposed as well, but was cancelled.", 2022)
    ).toBe(0);
    // No contrast: the delay is background to a claim still asserted.
    expect(suppressionScore("The line is expected to open in 2022 after it was delayed by floods.", 2022)).toBe(0);
  });
  it("recognizes a delay that prevented construction from starting", () => {
    const sentence = "Construction was scheduled to begin in 2009 but did not occur due to delays in the review.";
    expect(suppressionScore(sentence, 2009)).toBeGreaterThan(0);
  });
  it.each(["was not delayed", "was never delayed", "wasn't cancelled", "hasn’t been postponed"])(
    "keeps the claim when the article says it %s",
    (denial) => {
      expect(suppressionScore(`The line is expected to open in 2022, but ${denial} by floods.`, 2022)).toBe(0);
    },
  );
  it("does not veto a claim whose revised date has passed too", () => {
    const contrast = "The line was planned to open in 2018 but was delayed and is now expected to open in 2022.";
    const aside = "Originally planned to open in 2018, the line was delayed and is now expected to open by late 2022.";
    for (const sentence of [contrast, aside]) {
      expect(suppressionScore(sentence, 2018, 2026)).toBe(0);
      expect(suppressionScore(sentence, 2018, 2022)).toBeGreaterThan(0); // the revised date is still ahead
    }
    expect(suppressionScore("It was planned to open in 2018 but was delayed and will exceed its 2017 budget.", 2018, 2026)).toBeGreaterThan(0);
  });
  it("covers more speech verbs in attribution and schedule-change verbs in resolution", () => {
    // Rule 4: 'claimed/predicted' are reporting verbs (policy/biomedical prose).
    expect(suppressionScore("Avalere claimed in July 2022 that revenue would be lost and the program will end.", 2022)).toBeGreaterThan(0);
    expect(suppressionScore("Analysts predicted in 2020 that the vaccine will be approved.", 2020)).toBeGreaterThan(0);
    // Rule 3: 'later moved/pushed' signals the schedule was revised (resolved nearby).
    expect(suppressionScore("It anticipated starting experiments in 2020, but later moved that to 2023.", 2020)).toBeGreaterThan(0);
  });
});
