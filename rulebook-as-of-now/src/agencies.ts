// ABOUTME: Assigns each CFR chapter to a top-level agency using the official eCFR agency list.
// ABOUTME: Sub-agencies roll up to their parent so that "whole agency" really means the whole agency.

interface AgencyRecord {
	slug: string;
	name: string;
	cfr_references: { title: number; chapter?: string; subtitle?: string }[];
	children?: AgencyRecord[];
}

export interface AgencyOf { parent: string; name: string }

export function agencyLookup(agencies: AgencyRecord[]): (title: number, chapter: string) => AgencyOf {
	const byChapter = new Map<string, AgencyOf>();
	const claim = (a: AgencyRecord, parent: string) => {
		for (const r of a.cfr_references) {
			const key = `${r.title}:${r.chapter ?? r.subtitle ?? ""}`;
			if (!byChapter.has(key)) byChapter.set(key, { parent, name: a.name });
		}
	};
	// Sub-agencies first: where both claim a chapter, the more specific name is shown.
	for (const a of agencies) for (const c of a.children ?? []) claim(c, a.slug);
	for (const a of agencies) claim(a, a.slug);
	return (title, chapter) => byChapter.get(`${title}:${chapter}`) ?? { parent: `unlisted-${title}-${chapter}`, name: `Title ${title}, chapter ${chapter}` };
}
