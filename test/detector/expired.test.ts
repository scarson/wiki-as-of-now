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
    "In 2013, plans to build further units were suspended while funds will be sought.",
    "In October 2017, plans to renew the site were given funding to develop the project.",
    "This format was used at the 2014 Youth Games and will feature in the championships, which were held in 2015.",
    "A medical centre will occupy the rest of the space, and in 2019 the top level was renovated.",
    "The remainder of the campus (except the shop, which will become a depot) was torn down in 2011.",
    "The final engine was delivered in 2019 and production will wind down.",
    "The plan will be supported by loans, a part of which was disbursed to the state on 3 August 2021.",
    "This railway is planned to connect the mine to the port and construction began in mid-2020.",
    "The feeders will be placed along the route, but the state hampered the project so by 2020 the return remained on paper.",
    "Some 60 members signed a motion opposing plans to set up a commission in May 2008.",
  ])("does not list: %s", (s) => expect(kind(s)).toBeNull());

  it.each([
    "The deal was signed in 2015, and the line will open in 2019.",
    "Both were last contested in 2008 and will return in 2020.",
    "He was a member of the council from 2013 to 2017 and will remain in this role until 2021.",
    "The line was first projected to be complete by 2021; it is now planned to be fully operational by the end of 2025.",
  ])("still lists a plan told after its background: %s", (s) => expect(kind(s)).toBe("overdue_plan"));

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

describe("future wording that is often told as history", () => {
  it("keeps plans from before 2010, and very long sentences, apart", () => {
    expect(kind("The station will open in 2007.")).toBe("past_plan");
    expect(kind(`The station will open in 2019, ${"and trains call there on every working day ".repeat(4)}.`)).toBe("past_plan");
  });
  it("keeps a plan apart when the next sentence tells the same story in the past", () => {
    const next = "The Westfield extension was approved by the council.";
    expect(kind("The Westfield extension will open in 2019.", { next })).toBe("past_plan");
    expect(kind("The Westfield extension will open in 2019.", { next: "It has two platforms." })).toBe("overdue_plan");
  });
});

describe("articles about fictional characters", () => {
  it("does not read a story's own dates as plans", () => {
    const text = "In 2024, after learning that Ajak plans to stop the event, Ikaris feeds her to the Deviants before reuniting with the rest.";
    expect(kind(text, { title: "Characters of the Example Universe: A–L" })).toBeNull();
  });
});

describe("plans in an article about one past event", () => {
  const title = "Field hockey at the 2017 SEA Games";
  it("takes the event's year from the article title", () => {
    const c = classifySentence({ text: "The competitions will take place at the National Hockey Stadium.", heading: "", previous: "", next: "", title }, TODAY);
    expect(c).toMatchObject({ kind: "overdue_plan", cue: "will", due: "2017-12-31", year: 2017, rule: "will-event" });
    expect(kind("Eight teams are expected to take part.", { title: "2019 Pan Cup" })).toBe("overdue_plan");
    expect(kind("The winners will be promoted to the top division.", { title: "2015–16 Danish Cup" })).toBe("overdue_plan");
  });
  it.each([
    ["The winners will be promoted.", "2027–28 Danish Cup"],
    ["The winners will be promoted.", "Danish Cup"],
    ["He announced that he will resign.", "2018 Zlín by-election"],
    ["The next event will take place in 2027.", "2017 Pan Cup"],
    ["The android will destroy the city.", "2012 (film)"],
    ["The winners were promoted.", "2017 Pan Cup"],
    ["Players who lose their first match shall not be credited with prize money.", "2017 Pan Cup"],
    ["If two teams are level, goal difference will decide.", "2017 Pan Cup"],
  ])("does not list: %s (%s)", (s, t) => expect(kind(s, { title: t })).toBeNull());
});

describe("rules sections of event articles", () => {
  it("does not read a competition's rules as plans", () => {
    expect(kind("The winner will receive three points.", { title: "2017 Pan Cup", heading: "Tie-breaking criteria" })).toBeNull();
    expect(kind("The winner will receive three points.", { title: "2017 Pan Cup", heading: "Schedule" })).toBe("overdue_plan");
  });
});

describe("present-tense figures dated without \"as of\"", () => {
  it.each([
    "Its area is large, and its population is 6,540 (2012).",
    "The town has 12,300 inhabitants (2011 census).",
    "The school has about 850 students in 2014.",
    "According to the 2011 census, the village has 1,204 inhabitants.",
  ])("lists: %s", (s) => expect(kind(s)).toBe("dated_statement"));
  it("treats newer ones as recent", () => expect(kind("Its population is 6,540 (2022).")).toBe("dated_status"));
  it.each([
    "The population was 6,540 (2012).",
    "Its population is 6,540 (2025).",
    "The film Example 3 (2012) is a sequel.",
    "He has won 3 titles (2012).",
    "The town has 12,300 inhabitants (2021 census).",
  ])("does not list: %s", (s) => expect(kind(s)).toBeNull());
});

describe("past-tense plans with no outcome", () => {
  it.each([
    "The club announced that the stadium will be completed by 2013.",
    "In 2021, the accelerator announced that it will create its headquarters in Newark.",
    "On 28 March 2022, it was announced that the show will be held on 15 October 2022 in London.",
    "Scheduled to be released on June 11, 2021, the film began production in Merritt in 2020.",
    "In a letter protesting a march scheduled for 3 June 2007, he called it an outrage.",
    "On 13 May 2025 the team announced a project that will enhance the dressing room.",
    "On June 14, 2006, the airline notified the Department that it will continue its service until October 2006.",
    "In 2009 it was sold to a studio, which planned on launching an animated series in late 2015.",
    "The riding came into effect upon the call of the election, scheduled for October 19, 2015.",
    "The book, co-written with his son, scheduled for publication in 2011.",
    "Work began in October 2023 on flood defences, scheduled for completion in autumn 2025.",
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
    "Annual production exceeds 72 million litres as of 2017.",
    "As of 2016, 600 cities in Iran had access to 3G networks.",
    "As of 2010, the population density was 31 people per km2.",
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
    "As of October 2001, the game had been downloaded a million times.",
    "The song has sold 49,000 copies in the United States as of July 2016.",
    "As of 2016, it covered an area of 2.66 ha.",
    "The village has an area, as of 2009, of 2.67 km2.",
    "As of 2020, the genus contains 14 species.",
    "As of 2010, the state is divided into 12 districts.",
    "As of 2019, the commune has 9 villages.",
    "As of October 2014, the bill has 58 cosponsors.",
    "As of 2016, New York has one of the largest mounted units, with 55 horses.",
    "As of 2017, the trail runs for about 120 miles.",
    "As of 2020, the town has a total area of 2.52 sqmi, all land.",
    "As of November 2016, all 103 of the trains have been withdrawn.",
    "He (born 28 March 1995) is a sprinter who as of 5 April 2017 represents Exampleland.",
    "As of 2014 it is co-educational, after being a boys-only school for 117 years.",
    "As of 2020, the bypass is being expanded to four lanes with a speed limit of 110 km per hour.",
    "The 23 game hitting streak still stands, as of 2019, as a team record.",
  ])("keeps softer statuses, which may still hold, in their own group: %s", (s) => expect(kind(s)).toBe("dated_status"));

  it("does not treat the last figure for something that has ended as out of date", () => {
    expect(kind("As of 2011, the party had 340 members.", { subject: "Defunct political party Example was a political party in Spain." })).not.toBe("dated_statement");
  });

  it("does not expect new figures for a species or a single work", () => {
    const s = "As of 2015, about 40 cases have been reported.";
    expect(kind(s, { subject: "Species of beetle." })).toBe("dated_status");
    expect(kind(s, { subject: "2004 studio album by Example." })).toBe("dated_status");
    expect(kind(s, { subject: "Town in Norway." })).toBe("dated_statement");
  });

  it("treats figures in an article about one past year as part of that year", () => {
    const s = "As of 20 January 2017, foreign-exchange reserves have reached 361 billion dollars.";
    expect(kind(s, { title: "2017 Union budget of India" })).toBe("dated_status");
    expect(kind(s, { title: "Economy of India" })).toBe("dated_statement");
  });

  it("knows which countries have held no census since the one quoted", () => {
    const s = "As of the 2001 census, the village had 1,204 residents.";
    expect(kind(s, { subject: "Village in Volyn Oblast, Ukraine" })).toBeNull();
    expect(kind(s, { subject: "Village in Bihar, India" })).toBe("dated_statement");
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

  it.each([["Venezuela", 2011], ["Nigeria", 2006], ["Ethiopia", 2007], ["Yemen", 2004], ["Syria", 2004], ["Iran", 2016], ["Cuba", 2012], ["Myanmar", 2014], ["Algeria", 2008], ["Burundi", 2008]])("knows the newest census of %s is still %i", (place, year) => {
    const s = `According to the ${year} census, the town has a population of 14,300.`;
    expect(kind(s, { subject: `Town in ${place}` })).toBeNull();
    expect(kind(s, { subject: "Town in Serbia" })).toBe("dated_statement");
  });
  it("knows India's newest census is still 2011", () => {
    const s = "As of the 2011 census, the village had 1,204 residents.";
    expect(kind(s, { subject: "Village in Bihar, India" })).toBeNull();
    expect(kind(s, { subject: "Village in Poland" })).toBe("dated_statement");
    expect(kind("As of 2011, it had a population of 673, in 96 households.", { subject: "Village in Uttar Pradesh, India" })).toBeNull();
    expect(kind("As of 2011, it had 2 primary schools and no healthcare facilities.", { subject: "Village in Uttar Pradesh, India" })).toBeNull();
    expect(kind("As of 2011, the company has 340 employees.", { subject: "Indian software company" })).toBe("dated_statement");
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
