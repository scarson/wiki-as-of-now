---
title: Wikipedia:AI agent policy (wikitext)
source_url: https://en.wikipedia.org/wiki/Wikipedia:AI_agent_policy
permalink: https://en.wikipedia.org/w/index.php?oldid=1392757400
fetched: 2026-12-22
capture_method: MediaWiki API, prop=revisions, main slot wikitext
wikipedia_revision_id: 1392757400
wikipedia_revision_timestamp: 2026-12-21T23:56:24Z
content_hash_sha256: 657dae3496ae0286176cef4a50153e0fdbec51345c35e6c2764af923d1edfd93
---
~~~~wikitext
{{procedural policy|WP:AIAGENT}}
{{nutshell|Use of an AI agent to edit or take any logged action on Wikipedia requires first receiving approval from the [[Wikipedia:Bot policy#Approval process|bot approval process]]. Agents are also subject to rules for use of LLMs [[WP:LLM|to write articles]] and [[WP:LLMTALK|to participate on talk pages]].}}

[[AI agent]]s are software systems that use [[artificial intelligence]] (AI) models to make decisions, pursue goals, and take actions, and are capable of acting autonomously. Humans may provide the goals, parameters, and key decisions along the way, but this policy applies to agents regardless of how much human involvement there is.

Agents are subject to the [[Wikipedia:Bot policy|bot policy]], which applies to any software used to make automated changes or logged actions on Wikipedia. Before an agent makes any edit or logged action,{{Efn|name=logged|"Logged action" includes edits (to content, categorization, tags, or any other changes to a page), reverts, rollback, page creations, page moves, sending thanks, sending emails via MediaWiki, and any action logged at [[Special:Log]]. It does not include the action of reading pages or logging in.}} its human operators must go through the approval process, formally receive approval, and the bot must appear in the [[Special:ListUsers/bot|list of bots]]. The scope of the agent's activity is then strictly limited to the scope of the approval. The bot policy's exception for "limited testing without approval" does not apply to agents. The human operator is ultimately responsible for everything the agent does.

Agents are also subject to Wikipedia's [[Wikipedia:Policies and guidelines|policies and guidelines]] about [[Wikipedia:Writing articles with large language models|writing articles with large language models]] (LLMs) and [[Wikipedia:Talk page guidelines#LLM-generated|use of LLMs to participate in talk page discussions]], but may not take advantage of the exceptions inherent to the latter's [[Wikipedia:List of policies and guidelines|guideline]] status.

These requirements apply even when an agent acts directly on behalf of a human, uses a human's account, or makes only a single edit. Violating these rules also constitutes a violation of the site's [[:wmf:Policy:Terms of Use|Terms of Use]], including the provisions concerning applicable community policies. Where any part of this rule or the Terms of Use is ambiguous, leading to a situation where an agent cannot affirmatively conclude that its action is authorized, it must not perform that action and its human operator should instead seek clarification from the [[Wikipedia:Bot Approvals Group|Bot Approvals Group]].

Finally, while the [[Wikipedia:Ignore all rules|ignore all rules]] policy provides volunteers with some latitude to violate our rules in unusual circumstances, the exception does <em>not</em> apply to agents. If an AI agent would need to invoke WP:IAR to perform an action, that action must not be performed by the AI agent. In other words, this AI agent policy is mandatory in all cases.

== Notes ==
{{Notelist}}
{{Wikipedia artificial intelligence}}
{{Wikipedia policies and guidelines}}

[[Category:Wikipedia and artificial intelligence]]
~~~~
