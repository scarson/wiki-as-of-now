---
title: Wikipedia:Responsibly using large language models (wikitext)
source_url: https://en.wikipedia.org/wiki/Wikipedia:Responsibly_using_large_language_models
permalink: https://en.wikipedia.org/w/index.php?oldid=1392701772
fetched: 2026-12-22
capture_method: MediaWiki API, prop=revisions, main slot wikitext
wikipedia_revision_id: 1392701772
wikipedia_revision_timestamp: 2026-12-21T16:11:23Z
content_hash_sha256: ec2f8230df04300384dc1d5c7de0f8160707e7f31a687348b7ceafeb95f12a5d
---
~~~~wikitext
{{Short description|Explanatory essay on AI usage policy}}
{{further|Wikipedia:Large language models}}
{{for|the responsible use of LLM-assisted machine translation|Wikipedia:LLM-assisted translation}}
{{Supplement|interprets=Wikipedia:Writing articles with large language models|WP:LLMRESP}}
Per [[Wikipedia:Writing articles with large language models]] (LLMs{{efn|This essay and the policy do not distinguish between LLMs and [[AI agent]]s or [[chatbot]]s.}}), '''''the use of LLMs to generate or rewrite article content is prohibited'''''.{{efn|Exempted from this are basic corrections and [[Wikipedia:LLM-assisted translation|LLM-assisted translation]], though editors should familiarise themselves with the relevant requirements before attempting.}} However, if used responsibly, LLMs can still serve purposes outside of content generation and this essay seeks to walk editors through their responsibilities relating to this [[WP:GUIDES|content guideline]] and the usual [[Wikipedia:Core content policies|core content policies]]. 

Editors should only employ LLM assistance if they can do so [[WP:CIR|competently]] and this essay also intends to set out some of the relevant pitfalls to be aware of, rooted in established [[Wikipedia:Policies and guidelines|policies and guidelines]] that have [[WP:CON|consensus]] within the Wikipedia community. It is not intended to prescribe a course of action beyond adhering to Wikipedia's policies and guidelines.

== Research ==
{{shortcut|WP:LLMRESEARCH}}
=== Finding sources ===
[[AI agent|AI tools]] such as [[ChatGPT]] have seen increasing use as [[search engine]]s and are able to rewrite a conversational prompt into a keyword-based [[web query]], returning links cited to their answers.<ref>{{cite web|date=7 July 2025|website=[[Adobe Express]]|title=How ChatGPT is changing the way we search|url=https://www.adobe.com/express/learn/blog/chatgpt-as-a-search-engine}}</ref><ref>{{cite web|title=ChatGPT search|website=[[OpenAI]]|access-date=23 March 2026|url=https://help.openai.com/en/articles/9237897-chatgpt-search}}</ref> However, empirical research has suggested that at least half of LLMs' responses are not fully supported by the online sources they cite.{{sfn|Wu|Wu|Wei|Zhang|2025|p=1}} 

Therefore, to ensure that you are not adding content that contains [[WP:OR|original research]], you should manually read these sources and write the content yourself such that it reflects them as accurately as possible. Per [[WP:NEWLLM|the policy above]], you '''should not use''' the LLM-written summary cited to the source and you may choose to ignore it completely per the ''Direction and self-education'' section below. Given that Wikipedia policy requires encyclopedic content to represent [[WP:NPOV|all majority and significant minority views]], editors may still be required to read widely around a subject to ensure that what they end up writing is neutral. An LLM may not recommend the [[WP:BESTSOURCES|best sources]] available, which can potentially introduce bias into an article. LLMs can also be used to find sources across languages, though editors should at least be "[[WP:NONENG|reasonably certain]]" about the accuracy of any translated material. Editors should ensure that they read and verify these sources themselves, following the [[Wikipedia:LLM-assisted translation|guideline on LLM-assisted translation]] if used.

=== Direction and self-education ===
[[File:Разговляются.jpg|thumb|upright=1.2|A Wikipedia editor of 26 (right) who has adopted ChatGPT (left) as their tutor]]
Building an encyclopedia can entail having to write authoritatively about vast and complex topics. Given that Wikipedia is a project driven by volunteers who aren't necessarily experts in the subjects they write about, it may sometimes be alluring to turn to an LLM to clarify a key concept or a piece of peripheral context to help you understand and accurately [[paraphrase]] a source.

Empirical research on the use of LLMs in education has been mixed.{{sfn|Wang|Fan|2025|pp=1,3}} Some studies have found LLMs to improve students' engagement while others highlight their potential to provide inaccurate or biased information that can mislead students or instill [[cognitive bias]]es.{{sfn|Wang|Fan|2025|p=3}} Other research has found that, even when aided by real-time links, learning through LLMs can lead an individual to develop a shallower understanding of a topic compared to traditional web search.<ref>{{harvnb|Melumad|Yun|2025|p=1}}</ref><ref>{{cite web|last=Melumad|first=Shiri|date=19 November 2025|title=Learning with AI falls short compared to old‑fashioned web search|website=[[The Conversation (website)|The Conversation]]|url=https://theconversation.com/learning-with-ai-falls-short-compared-to-old-fashioned-web-search-269760}}</ref> The [[Wikipedia community]] considers content generated by LLMs to be "[[WP:RSML|generally unreliable]]".

In the course of their research, editors may turn to an LLM to help orientate them around the topic they're intending to write about, or to analyse an article for improvements and opportunities for expansion. Even if you consult the [[WP:BESTSOURCES|best sources]] available, having only used an LLM as an initial guide, they will still sometimes commit [[WP:AISLOP|original syntheses or hallucinations]]. If these mistakes are not caught, this has the potential to significantly skew the direction of your research and undermine your understanding of a topic. Inaccurately paraphrasing a source such that it no longer reflects the meaning of the original text contravenes Wikipedia's core policy prohibiting [[WP:OR|original research]]. If you do not have the time to do the appropriate due diligence around checking and correcting for the mistakes LLMs often make (or you don't think [[Canities subita|white hair]] would suit you), then you should stick to human-driven methods of research that are grounded in [[WP:RS|reliable sources]].

==== Source-based LLMs ====
[[Retrieval-augmented generation|Source-based]] LLMs such as [[Gemini Notebook]] (formerly NotebookLM) allow users to upload [[PDF]]s or webpage links, with the LLM then being able to use and cite the source(s) to respond to conversational prompts.<ref>{{cite web|last=Caplan|first=Jeremy|date=31 December 2025|title=The complete guide to NotebookLM|website=[[Yahoo Tech]]|url=https://tech.yahoo.com/ai/perplexity-ai/articles/complete-guide-notebooklm-103000660.html}}</ref> Users can copy-paste the cited text and search for it in the uploaded source{{efn|If you're not using a [[List of PDF software|PDF viewer]] with built-in search, you can use the following [[Table of keyboard shortcuts#System navigation|keyboard shortcuts]]:{{bulleted list|'Ctrl + F' for [[Windows]]|'⌘ Cmd + Space' for [[macOS]]|'⊞ Win (Gnome)' for [[Linux]]|'Search' for [[ChromeOS]]}}}} to find, or re-find, material relevant to their query. Editors intending to use these LLMs to orientate them around a source or to find relevant information should be aware that they will still sometimes [[WP:SYNTH|synthesise]] or [[Hallucination (artificial intelligence)|hallucinate]] information,{{sfn|Reyna|2025|loc=abstract}}{{efn|Compared to traditional LLMs like ChatGPT or [[Microsoft Copilot|Copilot]], LLMs based on retrieval-augmented generation are significantly less prone to hallucinations, though they may still occur.{{sfn|Reyna|2025|p=2}}}} meaning that they possess many of the same pitfalls as LLM-assisted web research. Editors '''should not use''' the [[WP:NEWLLM|LLM-written response]] and should ensure that they read the source(s) themselves and write any content such that it reflects them as accurately as possible.

==Copyediting==
{{shortcut|WP:LLMCE}}
{{expand section|date=July 2026}}

{{bq|Editors are permitted to use LLMs to suggest corrections to their own writing, and to incorporate them after human review. This is limited to spelling, punctuation, capitalisation, grammar, and other simple mistakes (it does not include the use of LLMs to "improve style or flow"). Editors must ensure that any text copyedited in this manner is still [[Wikipedia:Verifiability|supported by the sources cited]].|[[Wikipedia:Writing articles with large language models]]}}
{{LLM prompt and response
|date=22 Jul 2026
|prompt=({{diff|Wikipedia:Responsibly using large language models|1365557505|label=draft text}} author added in section). Review above text. List any errors but do not make suggestions.
|LLM=Chatbot
|response=The passage is generally clear, but these are the main issues I notice:
* Incorrect apostrophe: "LLM's" uses an apostrophe for a plural. Standard English uses "LLMs".
* Comparative construction: "more readable to readers less familiar with the work that you are as the author" contains an awkward comparison ("that you are") that is grammatically strained.
* Possessive form: "LLM's are prone" again uses an apostrophe where a plural is intended.
* Word repetition: "readable to readers" repeats the same root word in close proximity, making the sentence less smooth.}}

LLMs can be very helpful in reviewing draft text. Sometimes they suggest rewording that is clearly more readable to those unfamiliar with the topic. At the same time LLMs are prone to include promotional language and other [[AI slop|slop]], and to introduce subtle [[WP:TSI|source–text discrepancies]]. For this reason the editor community currently favors imperfect prose written by humans to smooth-sounding but questionably accurate text. Generally, you'll do well to avoid copy-pasting text.

Editors should show their work when using an LLM for fixing mistakes in their writing. First make your edit without LLM assistance. Then make another with the corrections applied by your LLM. This will help bring transparency that the machine generated text is not being added to Wikipedia.

This essay does not offer guidance on which LLM to use. If you are uncertain, it is far better you try copy editing using your own human abilities only.

== Citations and templates ==
Whether the [[Wikipedia:Writing articles with large language models]] policy prohibits using LLMs to generate or modify wikitext markup and templates remains ambiguous. A recent RfC found clear consensus against adding an explicit exception for citation formatting, but did not resolve whether all such use is prohibited or should attract sanctions.{{efn|See {{section link|Wikipedia:Village pump (policy)/Archive 215|RfC: AI use for generating citations within articles}} and formatting [[wikipedia:Village%20pump%20(policy)/Archive%20216#RfC:%20Permitting%20or%20prohibiting%20AI%20in%20creating/formatting%20Wikitext|RfC]]}} [[Wikipedia:AI noticeboard/Tiny Particle|One AINB case]] demonstrated that table formatting was not reverted. Editors who use an LLM for these tasks should verify every parameter and ensure that no LLM-generated prose is introduced into the article.

==See also==
*{{Section link|Wikipedia:Talk page guidelines#LLM-generated}} ([[WP:AITALK]]) — please don't use LLMs to generate talk page comments
*[[Wikipedia:Large language models and copyright]]
*{{Section link|Wikipedia:WikiProject AI Tools#Existing projects}} and [[Wikipedia:WikiProject AI Tools/Guide]]
*[[Wikipedia:Artificial intelligence resources]]
*[[Wikipedia:Basic copyediting]] and [[Wikipedia:LLM-assisted translation]] - the two exceptions to writing articles with LLMs

== Notes ==
{{notelist}}

== References ==
=== Citations ===
{{reflist}}

=== Bibliography ===
{{refbegin}}
* {{cite journal|last1=Melumad|first1=Shiri|last2=Yun|first2=Jin Ho|date=2025|title=Experimental evidence of the effects of large language models versus web search on depth of learning|journal=PNAS Nexus|volume=4|issue=10|article-number=pgaf316|url=https://academic.oup.com/pnasnexus/article/4/10/pgaf316/8303888?login=false&guestAccessKey=}}
* {{cite conference|last=Reyna|first=Jorge|date=2025|title=The Potential of Google NotebookLM for Teaching and Learning|conference=eLearn 2025 Conference|publication-place=Bangkok|url=https://www.researchgate.net/publication/393965130_The_Potential_of_Google_NotebookLM_for_Teaching_and_Learning}}
* {{cite journal|last1=Wang|first1=Jin|last2=Fan|first2=Wenxiang|date=2025|title=The effect of ChatGPT on students' learning performance, learning perception, and higher-order thinking: insights from a meta-analysis|journal=Humanities and Social Sciences Communications|volume=12|article-number=621|url=https://www.nature.com/articles/s41599-025-04787-y}}
* {{cite journal|last1=Wu|first1=Kevin|last2=Wu|first2=Eric|last3=Wei|first3=Kevin|last4=Zhang|first4=Angela|last5=Casasola|first5=Allison|last6=Nguyen|first6=Teresa|last7=Riantawan|first7=Sith|last8=Shi|first8=Patricia|last9=Ho|first9=Daniel|last10=Zhou|first10=James|date=2025|title=An automated framework for assessing how well LLMs cite relevant medical references|journal=Nature Communications|volume=16|article-number=3615|url=https://www.nature.com/articles/s41467-025-58551-6}}
{{refend}}

[[Category:Wikipedia essays about artificial intelligence]]
~~~~
