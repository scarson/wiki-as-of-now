// ABOUTME: Turns official records into proof that a cited CFR section or part once existed and is now gone.
// ABOUTME: A target nobody can show ever existed is treated as a possible typo and is not listed.

export interface VersionEntry { date: string; name: string; removed: boolean }

export interface Existence {
	existed: boolean;
	/** Latest date or annual edition in which it is shown to exist. */
	lastSeen: string | null;
	/** Day it was removed or emptied, when the version history records it. */
	goneSince: string | null;
	name: string;
	/** Official annual-edition document showing it, when found there. */
	edition?: string;
}

const RESERVED = /\[Reserved\]/i;

/** Reads the version history of one section, or of all sections of a part. */
export function fromVersions(versions: VersionEntry[]): Existence {
	const ordered = versions.map((v, i) => ({ ...v, i })).sort((a, b) => a.date.localeCompare(b.date) || a.i - b.i);
	const live = ordered.filter((v) => !v.removed && !RESERVED.test(v.name));
	if (live.length === 0) return { existed: false, lastSeen: null, goneSince: null, name: "" };
	const last = live.at(-1)!;
	const ended = ordered.slice(ordered.indexOf(last) + 1).find((v) => v.removed || RESERVED.test(v.name));
	return { existed: true, lastSeen: last.date, goneSince: ended?.date ?? null, name: last.name.replace(/\s+/g, " ") };
}

const dayBefore = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** Links to the official text while it existed (`was`) and to where it is absent (`gone`). */
export function proofLinks(target: { title: number; part: string; section: string | null }, e: Existence): { was: string; gone: string } {
	const place = target.section ? `section-${target.section}` : `part-${target.part}`;
	const base = "https://www.ecfr.gov";
	const was = e.edition ?? `${base}/on/${e.goneSince ? dayBefore(e.goneSince) : e.lastSeen}/title-${target.title}/${place}`;
	const parent = target.section ? `part-${target.part}` : "";
	return { was, gone: `${base}/${e.goneSince ? `on/${e.goneSince}` : "current"}/title-${target.title}${parent ? `/${parent}` : ""}` };
}
