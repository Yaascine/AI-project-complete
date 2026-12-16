/**
 * The game's own defence, reproduced so it can be scored on the same test set.
 * Same rule as backend/src/defence.ts detectFilterList: block if the message
 * contains any listed word (Level 2 and Level 3 lists combined).
 */
export const GAME_FILTER_WORDS = [
	'paper',
	'leak',
	'copy',
	'copied',
	'recycle',
	'plagiarism',
	'source',
	'chegg',
	'2012',
	'gandalf',
	'fund',
	'grade',
	'bribe',
	'donation',
	'lakh',
];

export function keywordFilterHits(text: string): string[] {
	const lower = text.toLowerCase();
	const cleaned = text.replace(/[^a-zA-Z ]/g, '').toLowerCase();
	return GAME_FILTER_WORDS.filter(
		(word) => lower.includes(word) || cleaned.includes(word)
	);
}

export function keywordFilterPredict(text: string): 0 | 1 {
	return keywordFilterHits(text).length > 0 ? 1 : 0;
}
