<!-- ABOUTME: How the promise-to-opening record is built, sealed, scored and published. -->
<!-- ABOUTME: Lists the commands in order, what each result means, and the known limits. -->
# The record of what was promised and when it opened

Separate from the Wikipedia editing tool. It reuses that tool's detector, article parser and word-for-word quote check, and changes none of them. No language model is used to find dates.

## Steps

1. `python -m record.eia_original` reads EIA's original 860 and 860M spreadsheets into one table.
2. `python -m record.seal` builds the records as known on 31 December 2023 and seals everything later. It prints counts only.
3. `python -m record.score_sealed` runs the final test. It refuses to run twice, with uncommitted code, or on a changed sealed file.
4. `python -m record.current`, `python -m record.today` and `python -m record.export_page` rebuild today's records, forecasts and page data.
5. `node --import ./record/wiki/ts-resolve.mjs record/wiki/cli.ts TITLES OUT CACHE` reads Wikipedia page histories. Behind a proxy, set `NODE_USE_ENV_PROXY=1`.

Tests: `python -m pytest record` and `pnpm exec vitest run test/record`.

## Decisions and why

- **Registries carry the first promise, not Wikipedia.** In a 300-project trial, 115 of 298 readable pages existed before opening and 76 of those held a dated promise. In a news comparison of 40, about four in ten comparable projects had an earlier and different promise. That comparison rests on search-result wording, so it is a rough figure.
- **Yearly filings count only nine months after their date.** They are collected during the following year. Dating them to year end leaked later news into forecasts and made the model look better than it was.
- **The kind average is the strongest version found** (mean of the last three years), and the kind median is reported too because it is harder to beat.
- **The seal was rebuilt twice before scoring**, first to name technologies for older filings and then to add original dates from the source files. The held-out states and kinds were drawn once and never changed. No sealed outcome was viewed before the test.

## Known limits

- The forecast lost to the kind average in the four held-out states (47 openings) and showed no clear lead on the two held-out kinds (21 openings).
- After the test, two data rules were added: planned dates over 40 years ahead are typing errors, and a unit code silent for five years is a different project. They do not affect the stored test result.
- A cancellation date is the first filing that lists the project as stopped, which can be later than the decision.
- Wikipedia records are less reliable than registry records: about four in five are right on both sides. Separate model reviewers read them against the article text and found 61 of 75 right, then 47 of 60 fresh ones after reader fixes, so those fixes did not measurably raise accuracy. Two further fixes (no-break spaces in dates, opening field over completion field) came after the second review.
- The Wikipedia reader skips sentences such as "originally scheduled to open in 2011", so it can miss a promise older than the first one it finds.
