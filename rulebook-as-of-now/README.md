<!-- ABOUTME: What Rulebook As Of Now is, how to run it, and how to refresh the published list. -->
<!-- ABOUTME: Start here; the reasoning behind the design is in docs/methodology.md. -->

# Rulebook As Of Now

Reads the whole US Code of Federal Regulations and lists passages whose own date, program or cross-reference has expired, each with the official document that shows it.

A listing says one thing: this date has passed, or this agency, program or section has ended, and here is the proof. It never says a rule should be changed or removed. An expired date can still have legal force, for example for old tax years.

This is a separate project that lives beside WikiAsOfNow. It has its own dependencies, tests and data, shares no code at run time, and can move to its own repository by copying this folder. It takes over the approach of WikiAsOfNow's `src/detector`: fixed rules, no language model, and an "as of" date passed in rather than read from the clock. An unchanged copy of that detector sits in `baseline/` for comparison only.

## What gets listed

| Kind | Example |
|---|---|
| States its own end date | "This section expires on December 31, 2019." |
| Window closed | "Through February 28, 2013, payment may be made by check." |
| One-time deadline passed | "Each pharmacy must notify the agency by May 13, 2009." |
| Period ended | "For fiscal year 2004, the allotment is $5." |
| Agency promise date passed | "The Board will publish the rates by July 1, 1998." |
| Ended agency or program | "Send the claim to the Interstate Commerce Commission." |
| Dead cross-reference | "See § 610.48", when that section existed once and is gone |

## Run it

Node 26, pnpm and Python 3. Everything downloads from official sites: `www.ecfr.gov`, `www.govinfo.gov` and `www.federalregister.gov`.

```bash
pnpm install && pnpm test && pnpm typecheck
```

Refreshing the list as rules change takes five steps, each safe to stop and restart:

```bash
rm -rf data/raw/latest data/work/latest          # 1. forget the previous copy
scripts/run.sh fetch-ecfr latest                  # 2. download today's CFR, about 1 GB
scripts/run.sh index latest && scripts/run.sh scan latest 2026-12-28   # 3. use today's date here
scripts/run.sh prove-references latest            # 4. look up proof for references not seen before
scripts/run.sh export-site --include-held-out && scripts/build-site.sh   # 5. write the page into data/work/site
```

Older yearly editions, used to test the list against later removals, come from `https://www.govinfo.gov/bulkdata/CFR/<year>/CFR-<year>.zip`. Save one as `data/raw/zips/CFR-<year>.zip`, then run `scripts/run.sh convert-annual <year>` and `scripts/run.sh index annual-<year>`.

Agencies and programs known to have ended are in `data/ended.json`, one row each with the official document and its exact words. Add a row there when another one ends.

## Where things are

- `src/` the detector: dates, sentences, references, ended agencies and programs, removals
- `scripts/` download, scan, proof lookup, sampling, scoring and page building
- `site/` the page's source
- `docs/rubric.md` what counts as "truly expired"; `docs/final-check.md` the four sealed tests, each written before it was run
- `docs/methodology.md` how it was built and measured, what was tried and dropped, and what remains uncertain
