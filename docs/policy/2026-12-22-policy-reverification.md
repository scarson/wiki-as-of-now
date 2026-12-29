<!-- ABOUTME: 2026-12-22 re-verification of every Wikipedia quotation in the GenAI compliance contract against the live pages. -->
<!-- ABOUTME: Lists quote drift, policy developments since June 2026, guardrail impact, and proposed amendments for the owner to decide. -->

# Policy re-verification, 2026-12-22

> **Status, 2026-12-29:** Sam approved all 13 proposed amendments (S1–S5 and N1–N8 in section 6). They are in version 1.1 of
> the contract. The rest of this report describes the contract as it was on 2026-12-22.

This report checks the compliance contract ([wikipedia-genai-compliance.md](wikipedia-genai-compliance.md),
last reviewed 2026-06-04) against live English Wikipedia. It proposes amendments and makes
none: the contract is unchanged, and every amendment below needs the owner's decision under
the contract's own amendment process.

## 1. Result

1. **Nothing found puts the current product out of line with Wikipedia's rules.** The basis for
   that is in section 5. It rests on reading the relevant source files, not on running the app.
2. **The contract is out of date about the rules.** The core rule was promoted from guideline to
   **policy** on 2026-12-05 and its text was rewritten. The contract's lead quotation no longer
   appears on that page.
3. **The contract misattributes its main supporting quotation.** The "research assistants to
   citation-formatting tools" passage is real and unchanged, but it was written by the RfC's
   *proposer* in the Background section. It is not in the closing statement, and it is not
   "the binding instrument's own statement". This error predates this review.
4. **The contract's reading of enforcement is no longer safe.** It says enforcement turns on
   content-policy compliance, "not mere AI involvement". The policy now prohibits LLM-generated
   article content outright and says persistent use "will result in" a block.
5. **Two later RfCs declined to add exceptions**, one of them for LLM-generated citations. Our citations
   are built without a model, so this supports the existing guardrail and removes one argument
   the contract leans on.
6. **A new AI agent policy** (2026-12-20) covers any edit or logged action by an agent, even with
   a human involved. The product takes no such action. The contract should record the rule,
   because it also binds coding agents working on this repository.

## 2. What was checked, and how

The six listed pages were re-captured with the `url-to-markdown` skill and also fetched as wikitext
from the MediaWiki API. Quotations were compared by script against the June capture, the new
capture and the live wikitext, after normalising whitespace, quotation marks, links and emphasis.

| Page | Status on the page today | Revision id | Revision timestamp (UTC) |
|------|--------------------------|-------------|--------------------------|
| [Writing articles with large language models](https://en.wikipedia.org/w/index.php?oldid=1392746655) | **Policy** (was guideline) | 1392746655 | 2026-12-21 22:13 |
| [Its March 2026 RfC](https://en.wikipedia.org/w/index.php?oldid=1369096440) | Closed RfC | 1369096440 | 2026-08-12 21:46 |
| [LLMs are bad search engines](https://en.wikipedia.org/w/index.php?oldid=1370389723) | Essay | 1370389723 | 2026-08-20 21:21 |
| [Artificial intelligence](https://en.wikipedia.org/w/index.php?oldid=1390618332) | Information page | 1390618332 | 2026-12-10 05:55 |
| [Reliable sources](https://en.wikipedia.org/w/index.php?oldid=1392340693) | Guideline | 1392340693 | 2026-12-19 05:03 |
| [LLM use disclosure](https://en.wikipedia.org/w/index.php?oldid=1383611909) | Essay | 1383611909 | 2026-11-03 18:04 |

Captures are in [sources/](sources/), prefixed `2026-12-22-`. Files ending `-wikipedia.md` come from
the skill; files ending `-wikitext.md` are raw wikitext. RfC closures and the talk-page thread quoted
below are in
[the discussion-excerpts capture](sources/2026-12-22-wikipedia-ai-policy-discussion-excerpts-wikitext.md).
The June captures are untouched.

**The skill's output is not a complete transcription of these pages.** This matters because the
contract relies on it as evidence:

- On the RfC it drops section headings and the first paragraph of the closing statement. In the
  June capture that made the proposer's text look like part of the closure, which is the likely
  cause of the misattribution in finding 3.
- On the policy page it drops the status banner and the hatnote pointing to research guidance.
- On the disclosure page it now cuts a paragraph off mid-sentence.
- On the Artificial intelligence page it drops the whole discussion-timeline table, which is where
  the new RfCs are listed.

It also reported `complete: true` each time. Separately, `content_hash_sha256` is not a usable drift
signal across skill runs: all six hashes changed, including the essay's, whose text did not. The
extractor's formatting changed (this run used trafilatura 2.4.0). Compare normalised text, or
revision ids.

## 3. Quote-by-quote results

Contract section numbers are given with their topic.

| # | Where in the contract | Quoted text | Result |
|---|------------------------|-------------|--------|
| 1 | 1.1, core rule | "the use of LLMs to generate or rewrite article content is prohibited" | **Gone** from the cited page; see below |
| 2 | 1.1, RfC scope | "More specialized, constructive use cases do exist, … does not aim to restrict any of these use cases." | Text **unchanged**; **attribution wrong** |
| 3 | 1.2, essay | "You should never use LLMs ... to research topics and find sources." | **Unchanged** |
| 4 | 1.3, reliable sources | "Content produced by LLMs, such as AI chatbots (eg. ChatGPT) and Grokipedia, is generally unreliable." | **Unchanged** |
| 5 | 1.3, reliable sources | "have a tendency to 'hallucinate' false information, including source citations … do not actually exist." | **Unchanged** |
| 6 | 1.4, disclosure nutshell | "If the content you add comes from an LLM, it is highly recommended that you disclose that." | **Unchanged** |
| 7 | 1.4, disclosure form | "Every edit assisted by a large language model (LLM) should be marked as LLM-assisted … This applies to all namespaces." | **Unchanged**; a new sentence follows it |
| 8 | 1.4, disclosure strength | "highly encouraged" | **Unchanged** |
| 9 | 1.5, sanctions, first sentence | "The imposition of sanctions requires evidence beyond basic stylistic or linguistic indications." | **Reworded** (joined to the previous sentence) |
| 10 | 1.5, sanctions, second sentence | "When evaluating possible LLM use, it is best to consider the full pattern … core content policies." | **Unchanged** |
| 11 | Change log, v1.0 entry | "does not aim to restrict"; "as research assistants to citation-formatting tools"; "research topics **and** find sources" | **Unchanged** fragments; the first two share the wrong attribution |

The section 1.3 reliable-sources quotations do have a stored June capture
(`2013-04-11-wikipedia-reliable-sources-wikipedia.md`; its filename carries the page's metadata date).
The wider machine-learning section changed only in adding "search engines that link the content or" to a
sentence we do not quote, plus shortcut housekeeping.

### Old and new text

**Row 1, core rule.**

- Old: "the use of LLMs to generate or rewrite article content is prohibited"
- New lead sentence: "Article content generated by large language models (LLMs) is strictly prohibited
  except for the uses as outlined below."
- New nutshell: "Don't use large language models such as AI chatbots to generate or rewrite article content."

The old sentence survives on the disclosure essay and on the supplement *Responsibly using large
language models*, both of which attribute it to the policy page. The new lead sentence dates from
2026-12-21, one day before this review, and was an ordinary edit by one editor, so it may change again.

**Row 9, sanctions.** The new sentence reads: "The writing style of some editors may appear similar to
the output of LLMs, meaning that the imposition of sanctions requires evidence beyond basic stylistic or
linguistic indications." The meaning is the same.

**Row 7, addition.** The disclosure essay now continues: "False denial of LLM-use when asked is likely to
be met with sanctions." That sentence was already in the June capture; the contract just does not quote it.

### Paraphrases and unquoted statements that no longer hold

| Contract statement | Today |
|--------------------|-------|
| 1.1: adopted "as a **guideline**"; the same status is assumed in 1.2, 2 and 3 | It is a policy |
| 1.1: copyediting allowed "provided the LLM introduces no content of its own" | Now: "This is limited to spelling, punctuation, capitalisation, grammar, and other simple mistakes. Editors are not permitted to use LLMs to "improve style or flow"." |
| 1.1: "The guideline cautions that LLMs can exceed what is asked and change the meaning" | That caution has been removed. Now: "Editors must ensure that any text copyedited in this manner is still supported by the cited sources." |
| 1.5: enforcement turns on content-policy compliance, "not mere AI involvement" | Contradicted; see section 4.1 |
| 2: the phrase "never use LLMs to find sources", in quotation marks | Not verbatim from any captured page. It is a paraphrase and should lose its quotation marks |
| Provenance note and change log: the 44–2 RfC tally was "unverifiable" and "not on the primary pages" | Incorrect today; see below |

**The 44–2 tally is real.** The closing statement begins: "In this discussion, with a grand total of 44
!VOTEs in favor compared to two !votes in opposition, there is clear, overwhelming support in favor".
The page history indicates it was already there in June: the closing edit (revision 1344379725, 2026-03-20)
added about 3,500 bytes, and later edits before the June review changed the page size by 2 bytes at most. The
June revision's text could not be retrieved to confirm this directly. The tally was missed because the skill's
output omits that paragraph.
`CLAUDE.md` and `AGENTS.md` both cite this tally as something `WebFetch` "fabricated". That example
is wrong and should be corrected or replaced, although the rule it illustrates (do not quote from a
summarising fetcher) is still sound.

## 4. Developments since June 2026

### 4.1 The core rule is now policy (2026-12-05)

[RfC closure](https://en.wikipedia.org/w/index.php?oldid=1389769025), revision 1389769025: "There is
consensus to promote WP:LLM to a policy." The closer counted "81 support / 34 oppose" and wrote: "while
some editors are concerned with "hallucinated references", many editors' opposition to LLM use is
unrelated to the quality of the generated content."

The [policy page](https://en.wikipedia.org/w/index.php?oldid=1392746655), revision 1392746655, now also says:

- "Persistent use of large language models outside of the above exceptions is considered disruptive and
  will result in an editor being blocked from editing." In June the wording was "can result in".
- "This policy also covers the use of small language models." This closes off any argument that a small
  model such as the Gemma model we use falls outside the rule.
- "Article content" means "any content which is part of, or intended to be part of, a mainspace article,
  including but not limited to article drafts in draftspace or userspace that are being prepared for
  mainspace, as well as rendered text in templatespace".

*Impact:* the no-machine-written-article-text guardrail already meets this. Good content is not a defence
for generated text, so the contract's enforcement paragraph should stop suggesting that it is.

### 4.2 No exception for LLM-generated citations (2026-09-13)

[RfC closure](https://en.wikipedia.org/w/index.php?oldid=1382267455), revision 1382267455: "there appears
to be consensus against the proposed exemption to WP:NOLLM." It also says: "the discussion did not establish
consensus on whether WP:NOLLM currently prohibits all LLM-assisted citation formatting or whether accurate,
carefully checked citations should attract sanctions."

*Impact:* the no-machine-derived-citations guardrail is now ahead of a live community concern. The contract
should stop describing us as an LLM "citation-formatting tool": our citation formatter uses no LLM, and the
LLM version of that activity is the disputed one.

### 4.3 No change on LLM-formatted wikitext (2026-10-22)

[Discussion closure](https://en.wikipedia.org/w/index.php?oldid=1384565324), revision 1384565324: "Consensus
not to change WP:NOLLM." Neither an explicit permission nor an explicit prohibition was adopted.

*Impact:* our wikitext output is a deterministic template fill. The guardrails cover citations and prose by
name, but not wikitext in general, so this is worth stating.

### 4.4 AI agent policy (2026-12-20)

[Wikipedia:AI agent policy](https://en.wikipedia.org/w/index.php?oldid=1392757400), revision 1392757400,
[promoted by RfC](https://en.wikipedia.org/w/index.php?oldid=1392578961) with "clear consensus in favor":

- "Use of an AI agent to edit or take any logged action on Wikipedia requires first receiving approval from
  the bot approval process."
- "this policy applies to agents regardless of how much human involvement there is."
- "These requirements apply even when an agent acts directly on behalf of a human, uses a human's account, or
  makes only a single edit."
- Logged action "does not include the action of reading pages or logging in."

During the RfC the policy's proposer wrote: "This has no effect on gathering and organizing data, or on
presenting things for you to act on." That is one editor's view, not policy text.

*Impact:* the product only reads. The commitment never to auto-submit edits is what keeps it outside this
policy, and a future "submit for me, with approval" feature driven by an agent would need bot approval. The
rule also applies to any coding agent that might test against live Wikipedia.

### 4.5 LLM-assisted source-finding: still not prohibited, still unsettled

- The policy's hatnote sends readers to *Responsibly using large language models*, section Research, for
  "guidance on using LLMs for purposes other than content generation".
- That [supplement](https://en.wikipedia.org/w/index.php?oldid=1392701772) (an explanatory essay, not policy),
  revision 1392701772, says: "if used responsibly, LLMs can still serve purposes outside of content
  generation". On finding sources: "you should manually read these sources and write the content yourself such
  that it reflects them as accurately as possible." Editors "should not use the LLM-written summary".
- An open [talk-page thread](https://en.wikipedia.org/w/index.php?oldid=1392706638), "As a search engine"
  (2026-12-19 to 21), begins: "This policy is conspicuously silent on whether editors may use LLMs to find
  sources". Most replies say research is outside the policy. One notes "it's not clear to everyone enforcing
  these rules that it doesn't apply to search-related uses."
- The essay *LLMs are bad search engines* is unchanged and still only an essay.

*Impact:* the bounded-LLM-role and human-verification guardrails match the supplement's advice closely. The
supplement and the hatnote are better support for our position than the misattributed RfC passage. They
do not amount to permission, and the contract should say so.

### 4.6 Presumptive removal of AI-generated content

This is [a guideline](https://en.wikipedia.org/w/index.php?oldid=1392143026), revision 1392143026. If an editor
is found to have a history of habitual AI misuse and further conditions are met, "edits to existing pages may be
reverted without review". It was adopted in May 2026 and linked from the policy page in June, but the contract
does not mention it.

*Impact:* the cost of a mistake falls on the editor's whole recent history, not on one edit. That raises the
stakes for the human-verification gate and for accurate disclosure.

### 4.7 Disclosure: no new mandate

Disclosure is still not required by policy. The essay still says that "no consensus formed". The page is an
essay, which the contract does not say.

### 4.8 To watch

A [village pump thread](https://en.wikipedia.org/w/index.php?oldid=1392843352), "AI policy RfCs, c. early
2027" (revision 1392843352, not captured because the page is large and still active), proposes a series of
RfCs to flesh out the policy. A participant has suggested that LLM-assisted source research be one of the
questions. That would bear directly on this product.

## 5. Is the product still in line?

| Rule today | What the code does | In line? |
|------------|--------------------|----------|
| No LLM-generated article content | The model returns search queries, a page URL, a verbatim excerpt and a yes/no support flag (`src/research/workers-ai-provider.ts`). None is offered as article text | Yes |
| LLM-generated citations have no exemption | `<ref>` text is filled from page metadata, with no model input (`src/worksheet/ref-assembler.ts`) | Yes |
| Agents may not edit or take logged actions without approval | A search of `src/` found only read calls to the Wikipedia API, and no edit or edit-token code | Yes |
| Disclose the AI's name and version (encouraged) | The edit summary names the logged model id, or says "unspecified model" (`src/worksheet/disclosure.ts`) | Yes |
| Read the sources yourself (supplement) | Citation is gated on a logged open of the source. As the contract says, an open does not prove reading | Yes, within that limit |

**One public-facing inaccuracy.** The About page tells readers the rule is a "generative-AI guideline"
(`src/app/about/page.tsx`, line 40), and comments in `src/about/compliance-content.ts` say "core guideline".
Both should change to "policy" when the contract does.

## 6. Proposed amendments

All of these are for the owner to accept, change or reject. Suggested order: the corrections in 6.2 first,
because the contract is publicly linked and currently misstates the rules.

### 6.1 Strengthens

**S1. Record the agent policy.** In "What the tool will never do", replace "Auto-submit edits to Wikipedia." with:

> - Submit an edit or take any other logged action on Wikipedia, whether automatically, on the user's behalf,
>   or through an AI agent. Wikipedia's AI agent policy requires bot approval for this even when a human is
>   involved in every step. This also binds coding agents working on this repository: they never edit
>   Wikipedia, including for testing.

`willNeverDo` in `src/about/compliance-content.ts` is transcribed from this list and would need the same change.

**S2. Extend the no-machine-derived-citations guardrail to all wikitext.** Add at the end of its text:

> The same applies to any wikitext the tool emits: templates, parameters and markup are filled
> deterministically, never by a model. In September 2026 the community rejected adding an exemption for
> LLM-generated citations, and we do not rely on the question of existing citation use being unresolved.

**S3. Define article text broadly in the no-machine-written-article-text guardrail.** Add:

> "Article" includes drafts, userspace pages being prepared for mainspace, and template text that readers
> see. The rule applies to every language model, including small ones.

**S4. Decline the copyediting exception.** Add to the same guardrail:

> Wikipedia's policy lets editors use an LLM to suggest simple corrections to their own writing. This tool
> does not offer that, so no model output ever sits next to the editor's article text.

**S5. Commit to truthful disclosure.** Add to the disclosure-practice section:

> The editor may reword the summary, but the tool never helps to conceal or deny AI assistance. Wikipedia's
> disclosure essay warns that "False denial of LLM-use when asked is likely to be met with sanctions."

### 6.2 Neutral wording refresh and factual corrections

These leave every guardrail as it is. N2 and N4 change the contract's stated justification, so they deserve
closer reading than the others.

**N1. Status and core quotation (section 1.1).** Rename the section "The core policy — generating or rewriting
article content" and replace its opening with:

> Wikipedia adopted this rule as a **guideline** through an RfC closed on 2026-03-20 and promoted it to
> **policy** through an RfC closed on 2026-12-05. As of revision 1392746655 (2026-12-21) it states (verbatim):
>
> > Article content generated by large language models (LLMs) is strictly prohibited except for the uses as
> > outlined below.
>
> and its nutshell reads (verbatim): "Don't use large language models such as AI chatbots to generate or
> rewrite article content."

Change "guideline" to "policy" wherever sections 1.2, 1.5, 2 and 3 mean this page. Leave it for the
reliable-sources guideline.

**N2. Correct the RfC attribution (section 1.1).** Replace the paragraphs from "Crucially, the RfC's closing
rationale" to "opinion, not a guideline.)" with:

> The policy regulates generated *content*. It does not say whether editors may use LLMs to find sources. The
> evidence that our use falls outside it is supportive but not binding:
>
> - The policy's own hatnote points to separate "guidance on using LLMs for purposes other than content
>   generation". That guidance, an explanatory essay, says LLMs "can still serve purposes outside of content
>   generation", and tells editors to "manually read these sources and write the content yourself".
> - The proposer of the March 2026 RfC wrote in its Background section (verbatim): "More specialized,
>   constructive use cases do exist, from using them as research assistants to citation-formatting tools, and
>   this guideline does not aim to restrict any of these use cases." This describes the proposal's intent. It
>   is not part of the closing statement or the policy text.
>
> Some editors read the policy more broadly. We therefore treat LLM-assisted source triage as tolerated, not
> as authorised. The tool's citation formatter does not use an LLM.

Sections 2 and 3 need matching edits: replace "The binding guideline's own scope statement does not restrict…
We rely on that." with "The policy does not address LLM-assisted research; supporting guidance accepts it if
the editor reads the sources and writes the text." In section 3, drop "the research-assistant /
citation-formatting use the guideline does not restrict" in favour of "research assistance, not content
generation". The v1.0 change-log entry should stay as history, with a new entry correcting it.

**N3. Update the carve-outs (section 1.1).**

> - **Simple corrections** to the editor's *own* writing, after human review: "This is limited to spelling,
>   punctuation, capitalisation, grammar, and other simple mistakes." Using an LLM to "improve style or flow"
>   is not permitted.
> - **LLM-assisted translation** from another-language Wikipedia, following the dedicated guideline.

**N4. Correct the enforcement section (1.5).** Replace it with:

> The policy states (verbatim): "The writing style of some editors may appear similar to the output of LLMs,
> meaning that the imposition of sanctions requires evidence beyond basic stylistic or linguistic
> indications. When evaluating possible LLM use, it is best to consider the full pattern of the editor's
> recent edits and whether the edits comply with core content policies." This governs what counts as
> *evidence*. It does not make good content a defence for generated text: persistent use outside the
> exceptions "will result in an editor being blocked from editing", and a separate guideline allows an
> habitual misuser's edits to be reverted without review.

**N5. Disclosure status (section 1.4).** Say "The disclosure essay" rather than "The disclosure page".

**N6. Correct the record on the tally.** Change the provenance note to say that the 44–2 tally appears in the
RfC's closing statement and was missed because the transcription omitted that paragraph. Correct the matching
example in `CLAUDE.md` and `AGENTS.md`.

**N7. Paraphrase in quotation marks (section 2).** Change ("never use LLMs to find sources") to: (never use
LLMs to find sources).

**N8. Dates, sources and method.** Update the review date and the "weeks old" remark; add the new captures to
the table in `sources/README.md`; and tell future reviewers to check raw wikitext alongside the skill's output
and not to rely on the content hash.

### 6.3 Would weaken: identified and not recommended

Each of these could be argued from the current rules. None is recommended.

| Possible change | Why someone might propose it | Why not |
|-----------------|------------------------------|---------|
| Make disclosure optional | The disclosure page is an essay | It undoes the mechanical-disclosure guardrail; the essay says many users have been blocked for misusing LLMs "and systematically not disclosing" |
| Offer LLM copyediting | The policy permits simple corrections | It puts model output beside article text and breaks the bounded-LLM-role guardrail |
| Let the model fill missing citation fields | The September RfC left existing use unresolved | The same RfC rejected the exemption because of fabricated fields |
| Let the model summarise sources or suggest wording | The supplement accepts LLM research | It also tells editors not to use the LLM's written response |
| Add submit-on-approval | An essay treats reviewed agent edits as semi-automated | The newer policy overrides it: approval is needed regardless of human involvement |

**Considered and left out:** adding "no AI-written text" to the generated edit summary. It would help with
reviewers, but the log cannot show what the editor pasted, so the tool would be asserting something it does not
know.

## 7. Limits of this review

- Wikipedia returned HTTP 429 to many requests from this shared network address. All six core pages and every
  page quoted here were retrieved. The attempts to fetch
  older revisions of the RfC, policy and essay pages failed, so statements about June wording rest on the
  committed June captures and on page-history metadata.
- Wikimedia's User-Agent policy, which the responsible-automated-access guardrail refers to, was not
  re-checked for the same reason. The contract does not quote it.
- Statements about talk-page opinion reflect individual editors, not consensus.
- The search for developments started from the Artificial intelligence page, its resources directory, the
  policy page's links and the active village pump page. A discussion linked from none of these would be missed.
- The policy page was edited ten times on 2026-12-21 alone. Re-check its wording immediately before
  adopting N1.

**Next review:** when the proposed early-2027 RfCs open, or by the end of March 2027, whichever is sooner.
