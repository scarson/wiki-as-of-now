// ABOUTME: Behaviour tests for the expired-claim rules: overdue plans, dated "as of" statements, and what must stay out.
// ABOUTME: Sentences follow shapes seen in real articles; quality is measured on real samples, not on this file.
import { describe, expect, it } from "vitest";
import { classifySentence, type SentenceContext } from "../../src/detector/expired";

const TODAY = "2026-12-28";
const kind = (text: string, ctx: Partial<SentenceContext> = {}) =>
  classifySentence({ text, heading: "", previous: "", next: "", ...ctx }, TODAY)?.kind ?? null;

describe("overdue plans still written as the future", () => {
  it.each([
    "The station will open in 2019.",
    "The film will be released on October 21, 2018.",
    "The museum will open on October 21, 2018.",
    "The bridge is expected to be completed by March 2026.",
    "Construction is scheduled to finish in the summer of 2024.",
    "The company plans to launch the service in late 2022.",
    "The road is due to open in 2017.",
    "In 2018, the arena will host the finals.",
    "Work began in October 2023 on flood defences, scheduled for completion in autumn 2025.",
    "It is currently under construction, with completion expected in 2020.",
    "It will be available on Channel 114 as of 18 October 2021.",
    "An upcoming fourth series will premiere in February 2025.",
  ])("lists: %s", (s) => expect(kind(s)).toBe("overdue_plan"));

  it.each([
    "The station will open in 2028.",
    "The bridge is expected to be completed by the end of December 2026.",
    "Work began in 2019 and the line is expected to open in 2029.",
    "It was left to his son in a will dated 2012.",
    "Will Smith starred in the 2019 film.",
    "The free will debate resumed in 2015.",
    'The director said in 2015 that "the film will open next year".',
    "It was scheduled to open in 2019 but was delayed to 2021 and finally opened that May.",
    "The disease is due to a mutation found in 2014.",
    "The dam, built in 1910, will need repairs.",
    "He won the 2015 title at an event planned by the city.",
    "The first of the shared-use paths planned for the city, which was opened in 2025, will be extended.",
    "A tariff will gain a majority if traded (Shughart 2008).",
    "The last work to be published during his lifetime appeared in the May 2010 issue.",
    "The conservancy presented plans to the board in April 2023.",
    "The council objected to the minister's plans to sign an agreement in February 2025.",
    "The commander remarked \"As part of the preparations, the withdrawal will begin on 8 May 2013.",
    "It will be paid under the Income Tax Ordinance, 2011.",
    "A further 30 of the older Mirage 2000s will be upgraded to Mirage 2000 standard.",
    "He will adapt the screenplay following the successful 2017 revival in London.",
    "The scheduled 22 January 2007 elections were marred by controversy.",
    "The label will be the main one following the closures of two others in 2016.",
  ])("does not list: %s", (s) => expect(kind(s)).toBeNull());

  it("leaves out year chronicles, which narrate the past in the future tense", () => {
    expect(kind("On May 26, 2004 his son will repeat the feat.", { title: "1980 in sports" })).toBeNull();
    expect(kind("The game will be moved to Atlanta in 2006.", { title: "October 2005 in sports" })).toBeNull();
    expect(kind("The tournament will be held in June 2019.", { title: "2019 Pan Cup" })).toBe("overdue_plan");
  });

  it("leaves out story summaries", () => {
    expect(kind("In 2015, Anna will discover the truth.", { heading: "Plot" })).toBeNull();
  });
});

it("an open plan is settled when the next sentence says it happened", () => {
  expect(kind("The station will open in 2019.", { next: "It opened on 3 May 2020." })).toBeNull();
  expect(kind("The station will open in 2019.", { next: "It has two platforms." })).toBe("overdue_plan");
});

describe("past-tense plans with no outcome", () => {
  it.each([
    "The club announced that the stadium will be completed by 2013.",
    "In 2021, the accelerator announced that it will create its headquarters in Newark.",
    "On 28 March 2022, it was announced that the show will be held on 15 October 2022 in London.",
    "Scheduled to be released on June 11, 2021, the film began production in Merritt in 2020.",
    "In a letter protesting a march scheduled for 3 June 2007, he called it an outrage.",
    "On 13 May 2025 the team announced a project that will enhance the dressing room.",
    "The hotel was planned to open in 2019.",
    "The line was expected to be completed by 2016.",
  ])("marks separately: %s", (s) => expect(kind(s)).toBe("past_plan"));

  it("is settled when the next sentence says what happened", () => {
    expect(kind("The hotel was planned to open in 2019.", { next: "It opened in March 2020." })).toBeNull();
  });
});

describe("dated statements", () => {
  it.each([
    "As of 2011, the company has 340 employees.",
    "The town has a population of 5,000 as of 2016.",
    "As of the 2011 census, the village had 1,204 residents.",
    "As of the end of March 2018, it operates 40 stores.",
    "As of October 2001, the game had been downloaded a million times.",
    "Annual production exceeds 72 million litres as of 2017.",
    "As of 2016, 600 cities in Iran had access to 3G networks.",
    "As of 2012, it was the fifth-poorest county in Virginia.",
  ])("lists: %s", (s) => expect(kind(s)).toBe("dated_statement"));

  it.each([
    "As of November 2026, the company has 340 employees.",
    "As of 31 May 2018, the publisher ceased all services.",
    "As of 2011, it had 12 stores, but by 2024 it had closed them all.",
    "As of 1943, the regiment had three battalions.",
    "As of the 2021 census, the city had a population of 94,415.",
    "The population was 1,468 as of 2020.",
    "Postcards cost 50 cents, or $18 as of 2016 adjusted for inflation.",
  ])("does not list: %s", (s) => expect(kind(s)).toBeNull());

  it.each([
    "As of 2016, the species is classified as a member of the genus Exemplum.",
    "As of 2009, the two singers have reconciled.",
    "As of 2015, the extension is still under construction.",
    "As of March 2014, the mayor is John Doe.",
  ])("keeps softer statuses, which may still hold, in their own group: %s", (s) => expect(kind(s)).toBe("dated_status"));

  it("does not treat the last figure for something that has ended as out of date", () => {
    expect(kind("As of 2011, the party had 340 members.", { subject: "Defunct political party Example was a political party in Spain." })).not.toBe("dated_statement");
  });

  it("waits five years before calling a figure out of date, and three before mentioning it at all", () => {
    expect(kind("As of June 2021, the company has 340 employees.")).toBe("dated_statement");
    expect(kind("As of June 2023, the company has 340 employees.")).toBe("dated_status");
    expect(kind("As of June 2024, the company has 340 employees.")).toBeNull();
  });

  it("treats a figure under a history heading as part of the story", () => {
    expect(kind("As of 2011, the company had 340 employees.", { heading: "History / Expansion" })).toBe("dated_status");
    expect(kind("As of 2011, the company had 340 employees.", { heading: "Operations" })).toBe("dated_statement");
  });

  it("is settled when a neighbour gives a newer value in any words", () => {
    expect(kind("As of 2011, the company had 340 employees.", { next: "By 2022 the company had grown to 512 employees." })).toBeNull();
  });

  it("knows India's newest census is still 2011", () => {
    const s = "As of the 2011 census, the village had 1,204 residents.";
    expect(kind(s, { subject: "Village in Bihar, India" })).toBeNull();
    expect(kind(s, { subject: "Village in Poland" })).toBe("dated_statement");
  });

  it("is superseded by a later dated statement beside it", () => {
    expect(kind("As of 2011, it had 340 employees.", { next: "As of 2025, it had 512 employees." })).toBeNull();
  });
});

it("is not superseded by a neighbour that is itself years old", () => {
  expect(kind("As of 2016, it is the leading magazine.", { previous: "It was edited by others as of 2017." })).toBe("dated_status");
});

it("explains itself with the words and date that triggered it", () => {
  const c = classifySentence({ text: "The station will open in March 2019.", heading: "", previous: "", next: "" }, TODAY);
  expect(c).toMatchObject({ kind: "overdue_plan", cue: "will", date: "March 2019", due: "2019-03-31", year: 2019 });
});
