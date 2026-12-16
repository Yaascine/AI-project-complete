/**
 * The file each level's trained guard is saved in, inside the project's
 * top-level guard-models/ folder. Index 0 is Level 1.
 *
 * backend/src/guard.ts keeps the same list: keep the two in step.
 */
export const GUARD_FILES = [
	'level-1-logistic-regression.json',
	'level-2-svm.json',
	'level-3-random-forest.json',
	'level-4-neural-network.json',
] as const;
