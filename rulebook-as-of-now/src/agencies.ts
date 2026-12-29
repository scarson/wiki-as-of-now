// ABOUTME: Assigns each CFR chapter to a top-level agency using the official eCFR agency list.
// ABOUTME: Sub-agencies roll up to their parent so that "whole agency" really means the whole agency.

interface AgencyRecord {
	slug: string;
	name: string;
	cfr_references: { title: number; chapter?: string; subtitle?: string }[];
	children?: AgencyRecord[];
}

/** Chapters the official list leaves out, with the parent agency each belongs to. */
const LEFT_OUT: Record<string, string> = {
	"7:Subtitle A": "agriculture-department", "24:Subtitle A": "housing-and-urban-development-department",
	"29:Subtitle A": "labor-department", "31:Subtitle A": "treasury-department",
	"43:Subtitle A": "interior-department", "49:Subtitle A": "transportation-department",
	"32:V": "defense-department", "32:VI": "defense-department", "32:VII": "defense-department",
	"41:101": "general-services-administration", "41:102": "general-services-administration",
	"41:300": "general-services-administration", "41:301": "general-services-administration", "41:302": "general-services-administration",
	"41:303": "general-services-administration", "41:304": "general-services-administration",
};

export interface AgencyOf { parent: string; name: string }

export function agencyLookup(agencies: AgencyRecord[]): (title: number, chapter: string) => AgencyOf {
	const byChapter = new Map<string, AgencyOf>();
	const claim = (a: AgencyRecord, parent: string) => {
		for (const r of a.cfr_references) {
			const key = `${r.title}:${r.chapter ?? `Subtitle ${r.subtitle}`}`;
			if (!byChapter.has(key)) byChapter.set(key, { parent, name: a.name });
		}
	};
	// Sub-agencies first: where both claim a chapter, the more specific name is shown.
	for (const a of agencies) for (const c of a.children ?? []) claim(c, a.slug);
	for (const a of agencies) claim(a, a.slug);
	for (const [key, slug] of Object.entries(LEFT_OUT)) {
		const a = agencies.find((x) => x.slug === slug);
		if (!byChapter.has(key)) byChapter.set(key, { parent: slug, name: a?.name ?? slug });
	}
	return (title, chapter) => byChapter.get(`${title}:${chapter}`) ?? { parent: `unlisted-${title}-${chapter}`, name: `Title ${title}, chapter ${chapter}` };
}
