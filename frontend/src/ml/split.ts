import { createRandom, shuffled } from './random';

/** Stratified train/test split: both sets keep the same safe/attack ratio. */
export function stratifiedSplit(
	labels: number[],
	testFraction: number,
	seed: number
) {
	const random = createRandom(seed);
	const train: number[] = [];
	const test: number[] = [];
	[0, 1].forEach((label) => {
		const indices = shuffled(
			labels
				.map((value, i) => (value === label ? i : -1))
				.filter((i) => i >= 0),
			random
		);
		const testCount = Math.round(indices.length * testFraction);
		test.push(...indices.slice(0, testCount));
		train.push(...indices.slice(testCount));
	});
	return {
		train: train.sort((a, b) => a - b),
		test: test.sort((a, b) => a - b),
	};
}

/** Stratified k-fold: returns k (train, validation) index pairs. */
export function stratifiedKFold(labels: number[], k: number, seed: number) {
	const random = createRandom(seed);
	const folds: number[][] = Array.from({ length: k }, () => []);
	[0, 1].forEach((label) => {
		shuffled(
			labels
				.map((value, i) => (value === label ? i : -1))
				.filter((i) => i >= 0),
			random
		).forEach((index, position) => folds[position % k].push(index));
	});
	return folds.map((validation, f) => ({
		train: folds
			.filter((_, g) => g !== f)
			.flat()
			.sort((a, b) => a - b),
		validation: [...validation].sort((a, b) => a - b),
	}));
}
