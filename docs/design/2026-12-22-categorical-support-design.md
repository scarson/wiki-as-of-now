<!-- ABOUTME: Design proposal for replacing the advisorySupport boolean with a category: resolving, related only, or unrelated. -->
<!-- ABOUTME: Covers the stored shape, existing packs, prompt wording, a cheap test to run first, and an implementation outline. Nothing here is implemented. -->

# Categorical support label — design proposal

**Status:** Proposal for Sam's review. No code until sign-off.
**Date:** 2026-12-22
**Builds on:** the [calibration design](2026-07-18-advisory-support-calibration-design.md), which names this as the next step if a better prompt definition failed, and [online-eval batch 2](../plans/online-eval/batch-2026-07-19.md), which showed that it did.

## Recommendation

**Run a small classification test first, then decide.** The test asks the live model to label the 41 quotes a human has already judged. It costs about 41 short model calls and needs no searches.

- If the model can tell resolving quotes from related ones, build the category as described here.
- If it cannot, a new field shape will not help. Drop the per-card label instead and let the human judge every card.

## The problem

Across both evaluation batches the model marked **41 of 41** cards as supporting. A human judged 12 of those as not resolving the claim. The flag carries no information.

The softer banner wording ("model suggests support — verify sources") limits the damage, but a card that merely repeats the original expectation still shows "✓ appears to support".

## Why a category might work, and why it might not

The model picks pages that seem to resolve the claim and labels its own picks in the same answer. Having picked a page, saying "true" is the consistent thing to do. A category gives a related page an honest label that does not contradict the pick.

That is a hypothesis. The better-worded boolean was also a reasonable idea, and it changed nothing. The test separates two explanations:

| Result | Meaning | Next step |
|---|---|---|
| Labels are right when each quote is asked about alone | The model can judge; picking and labeling together is what fails | Build the category. If batch 3 is still constant, label in a separate call |
| Labels are wrong even when asked alone | The model cannot judge this | Drop the label |

**Pass mark, set in advance:** at least 9 of the 12 non-resolving quotes labeled as not resolving, and at least 26 of the 29 resolving quotes labeled resolving. These thresholds are a judgment call; change them before the run, not after. Twelve quotes, several from one pack, support a go or no-go decision but not an accuracy figure.

## The design

**The field.** `support: "resolving" | "related_only" | "unrelated"` replaces `advisorySupport` on proposals and cards. These are the words the human rubric already uses, so model and human labels compare directly.

**Existing packs.** Packs are write-once and keep their boolean. Reading one yields a fourth value, `"unlabeled"`, used only when reading:

- A stored `true` is not turned into `resolving`. It was a constant, and mapping it would launder noise into a stronger claim.
- Existing claims would move from "model suggests support" to the weaker "possible update" state. That is a visible change and an accurate one.

This is backward compatibility, which needs your approval. The alternatives are worse: deleting the old packs destroys the record and pays for the research again, and treating them as unreadable hides real evidence.

**An invalid label from the model** becomes `"unlabeled"` for that card. Today one bad field rejects the entire answer, and a second failure stores an empty pack for good.

**Where it shows:**

| Label | Card text | Effect on the claim's state |
|---|---|---|
| `resolving` | "appears to state the current status" | "model suggests support — verify sources" |
| `related_only` | "related; may not resolve the claim" | "possible update" |
| `unrelated` | "may be unrelated" | "possible update" |
| `unlabeled` | "not assessed" | "possible update" |

Every card stays visible. Order by label, then by the order proposed.

**Prompt wording** for the label:

> support = "resolving" if the proposedQuote itself says what has happened to the claim's dated expectation. Either it was cancelled, superseded, paused or failed, whenever that was reported; or, as of a time after the claim's anchor year, the event happened, moved to a stated new timeframe, or is described as still pending.
> support = "related_only" if the quote concerns the same subject but does not say what happened. This includes quotes that repeat the original expectation or timeframe.
> support = "unrelated" if the quote concerns something else.
> Propose relevant pages whatever the label. Never drop a page because of it.

Cancellation carries no date condition. In batch 2 a 2020 cancellation settled a claim about 2025, and the current wording would exclude it.

## Compliance

- The label stays advisory, and the human still opens the source. That satisfies the support-checking guardrail.
- Picking and labeling remain part of triage, which the bounded-role guardrail allows. A separate labeling call would still be the same assessment on the same retrieved pages. I read that as permitted, but it should be confirmed before it is built.
- Nothing is hidden, and detection and the audit log are untouched.

## Deployment

The research worker and the web app deploy separately, so one may briefly run ahead of the other. An older reader that meets a card without `advisorySupport` treats it as not supporting. That is the weaker claim, so both the gap and a rollback are safe. No migration is needed, because cards are stored as JSON.

## Implementation outline

A full plan should wait for the test result, which may change the shape. Each step is test-first:

1. Add the type and a pure function that reads a stored card's label. Cover both booleans, all three labels, a missing field and an unknown value.
2. Use it when reading packs in `src/db/research-packs.ts`. Test a stored pack of each shape, and one holding both.
3. Update the triage prompt and the answer check in `src/research/workers-ai-provider.ts`. Test that one bad label no longer rejects the answer.
4. Carry the label through `src/research/verify-proposal.ts` and `src/worksheet/evidence-card.ts`.
5. Derive the claim state in `src/worksheet/honesty-state.ts`, where two functions share the rule. Test all four labels in each.
6. Update `src/app/worksheet/components/EvidenceCard.tsx`, showing the label as text, not by colour alone.
7. Update test fixtures: `advisorySupport` appears in 15 test files.
8. Run batch 3 and report the full label-by-verdict table and cards per pack. A drop in cards per pack is a failure even if the labels improve.

## Decisions for Sam

1. Run the 41-quote test on the live model?
2. Are the pass marks right?
3. Approve reading old packs as "not assessed", which weakens the state shown for existing claims?

## Alternatives considered

- **Build it now without the test.** This is what the earlier design implied. Rejected because the test is far cheaper than changing a stored format across 15 test files, and one plausible fix has already failed.
- **Numeric confidence with a threshold.** Rejected in the earlier design. Forty-one judged quotes still cannot set a threshold.
- **A date rule instead of the model**, such as requiring a later year in the quote. Rejected earlier because it demotes a correct gold quote that names no year.
- **Keep the boolean and rename it.** The label would still be constant.

## Still uncertain

- The judged quotes come from pages the model had already picked, so they include few truly unrelated ones. The test says little about that label.
- Judging a quote alone removes the page around it. If the result is borderline, repeat it with the surrounding text the card already stores.
