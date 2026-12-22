---
title: Wikipedia:Presumptive removal of AI-generated content (wikitext)
source_url: https://en.wikipedia.org/wiki/Wikipedia:Presumptive_removal_of_AI-generated_content
permalink: https://en.wikipedia.org/w/index.php?oldid=1392143026
fetched: 2026-12-22
capture_method: MediaWiki API, prop=revisions, main slot wikitext
wikipedia_revision_id: 1392143026
wikipedia_revision_timestamp: 2026-12-17T23:29:48Z
content_hash_sha256: e91c49f18af278d07f6915f35451f329d89461f91dc13995082be21b36c0c36e
---
~~~~wikitext
{{distinguish|Wikipedia:Copyright violations#Presumptive deletion}}
{{guideline|section=|deletion guideline||WP:LLMPRV|WP:LLMPROD|WP:AIPROD}}
{{Deletion policy list}}

The use of [[large language models]] (LLMs) and [[artificial intelligence]] (AI) to rewrite or generate article content is [[WP:NOLLM|largely prohibited]] on Wikipedia. When a user has been determined to have a history of habitual AI use, a series of their contributions may be assumed to violate [[WP:PAGS|Wikipedia's policies and guidelines]]. In this case, '''edits to existing pages may be reverted without review''', and articles where the editor is the only significant contributor may be nominated for '''a special [[WP:PROD|proposed deletion]] process, LLMPROD''',{{efn|[[Special:Permalink/1352983939#RfC on presumptive removal of AI-generated content|RfC on presumptive removal of AI-generated content]]}} subject to the requirements below. These two processes are collectively known as '''presumptive removal'''.

Any editor can reverse a presumptive removal. When doing so, they must review the content and its sources to ensure that it complies with policies and guidelines, which may require reworking the content.

== Requirements ==
The following requirements must apply for presumptive removal of AI-generated content:
<ol>
<li> The editor who added the content either: 
<ol type="A">
<li> is blocked for LLM use,{{efn|Including partial blocks.}} </li>
<li> is inactive{{efn|Defined as having not made more than 5 mainspace edits in the last 30 days.}} and there is strong evidence of habitual LLM misuse, </li>
<li> discloses that they have misused LLMs and consents to clean-up of their past edits, or </li>
<li> is subject to consensus at a noticeboard such as [[WP:AINB]] or [[WP:ANI]] that presumptive removal is appropriate. </li>
</ol></li>
<li> If a block remains active, it is not being appealed or discussed, and it is old enough{{efn|This may vary depending on user activity, but is usually around one week.}} such that the blocked editor has had sufficient time to appeal. </li>
<li> The contributions to be removed{{efn|It is necessary to determine when the editor first started using AI to generate content. Edits before 30 November 2022 (the release date of [[ChatGPT]]) are very unlikely to be AI-generated.}} coincide in timing and pattern with edits determined very likely to be AI-generated. </li>
</ol>

==Process==
For clarity, editors engaging in presumptive removal (whether through reverting edits or proposing articles for deletion) should include in their [[WP:EDITSUMMARY|edit summary]]: 
* A link to this guideline
* A link to a discussion about the contributions of the editor in question (such as a [[WP:AINB]] thread) that clearly justifies the removal in line with {{slink|#Requirements}} 
* An invitation for any editor to take responsibility for the removed content by reinstating it while ensuring it complies with policies and guidelines
An example of such an edit summary may be: {{tqb|[[WP:LLMPRV|Presumptive removal of LLM-generated content]], see [[WP:AI Noticeboard/Example|AI cleanup investigation]]. Feel free to reinstate by following [[WP:LLMPRVOBJ|the procedures for disputing presumptive removal of LLM-generated content]].}}
This summary can be produced using the following code:

<syntaxhighlight lang="wikitext" copy="true">
[[WP:LLMPRV|Presumptive removal of LLM-generated content]], see [[WP:AI noticeboard/Example|AI cleanup investigation]]. Feel free to reinstate by following [[WP:LLMPRVOBJ|the procedures for disputing presumptive removal of LLM-generated content]].
</syntaxhighlight>

A justification specific to the article is optional but recommended.

When proposing the deletion of an article ("PRODing"), make sure the creator is its only significant contributor. Then, add {{[[template:prod llm|subst:prod llm]]}} to the top of the article to nominate it.{{efn|An article can be LLMPROD'd multiple times, contrary to the standard [[WP:PROD]] process wherein articles can only be PROD'd once.}} If the tag has not been removed within 5 days, an uninvolved administrator will check that the PROD complies with {{slink|#Requirements}} and, if so, delete the article.

== Reversing removal of content ==
{{shortcut|WP:LLMPRVOBJ}}
An editor objecting to the removal of content may assume responsibility for the content, as well as the [[WP:ONUS|onus]] to achieve [[Wikipedia:Consensus|consensus]] for its inclusion. Assuming responsibility requires that all content and its sources be closely reviewed and reworked as needed, to ensure that they comply with policies and guidelines. Besides potentially removing the content, a review may involve checking that the cited sources [[WP:V|support the content]] and are [[WP:RS|reliable]], determining whether the content is [[WP:DUE|due]] for inclusion, and reworking the content to revise the [[WP:TONE|tone]] and resolve possible [[WP:COPYVIO|copyright violations]]. Editors may find '[[WP:STUBBIFY|stubbifying]]' to be the easiest solution, so long as what remains is reviewed. After these steps have been taken the reviewed and revised content may be restored. If objecting to a proposed deletion, also remove the {{tl|prod llm/dated}} template from the page.

If the PROD timeframe is too short, editors are free to '[[WP:USERFY|userfy]]' PROD'd articles and remove the tag, provided that they do the above before moving them back to [[WP:MAINSPACE|mainspace]]. If the article has already been deleted, any editor may [[Wikipedia:Requests for undeletion|request its undeletion]], provided they also do the above shortly thereafter. Repeatedly restoring content that violates policies and guidelines will likely be met with [[WP:BLOCK|sanctions]].

== See also ==
* {{section link|Wikipedia:Criteria for speedy deletion#G15}}
* [[Wikipedia:Proposed deletion of biographies of living people]]
* {{section link|Wikipedia:Copyright violations#Presumptive deletion}}
*[[Wikipedia:Artificial intelligence resources]]
*[[:Category:AI-generated content proposed for deletion]]

== Notes ==
{{notelist}}
[[Category:Wikipedia and artificial intelligence]]
{{Wikipedia artificial intelligence}}
~~~~
