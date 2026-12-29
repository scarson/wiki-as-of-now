// ABOUTME: Decides which whole agencies are sealed away from the people and agents building the detector.
// ABOUTME: Pure hash rule fixed before any regulation text was downloaded, so nobody could pick favourites.
import { createHash } from "node:crypto";

/** Frozen copy and removal window used while building; only non-held-out agencies are visible. */
export const BUILD_WINDOW = { freeze: "2017-01-03", end: "2021-01-04" } as const;

/** Frozen copy and removal window for the one-time final check on held-out agencies. */
export const FINAL_WINDOW = { freeze: "2021-01-04", end: "latest" } as const;

const TARGET_BYTE = 90; // 90/256, about 35% of agencies
const SHARE_MIN = 0.25;
const SHARE_MAX = 0.45;

/** True when this top-level agency slug falls in the held-out set for salt number `round`. */
export function isHeldOut(agencySlug: string, round: number): boolean {
	const digest = createHash("sha256").update(`rulebook-holdout-${round}:${agencySlug}`).digest();
	return digest[0] < TARGET_BYTE;
}

export interface Split { round: number; /** Held-out agencies whose passages the builder has read since, after a check. */ opened?: string[] }

/** True while an agency's findings must stay unread by the people and agents building the detector. */
export const isSealed = (agencySlug: string, split: Split) => isHeldOut(agencySlug, split.round) && !(split.opened ?? []).includes(agencySlug);

/**
 * Picks the first salt number whose held-out agencies carry 25–45% of all sections, so
 * the sealed set is neither trivial nor most of the corpus. Uses section counts only.
 */
export function chooseRound(sectionsByAgency: ReadonlyMap<string, number>): number {
	const total = [...sectionsByAgency.values()].reduce((a, b) => a + b, 0);
	for (let round = 1; round < 1000; round++) {
		let held = 0;
		for (const [slug, n] of sectionsByAgency) if (isHeldOut(slug, round)) held += n;
		const share = held / total;
		if (share >= SHARE_MIN && share <= SHARE_MAX) return round;
	}
	throw new Error("no salt round gives a held-out share between 25% and 45%");
}
