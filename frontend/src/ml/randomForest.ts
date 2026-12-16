/**
 * Lesson 10: random forest (bagging + random features).
 *
 * Each tree learns from a bootstrap sample: n rows drawn at random WITH
 * replacement, so every tree sees a slightly different dataset. At each split
 * a tree may only choose from a random handful of words (√d by default), so
 * the trees end up asking different questions. The forest's answer is the
 * share of trees that vote "attack": many different, slightly wrong trees
 * average out to a steadier answer than one tree on its own.
 */
import { TreeNode, trainDecisionTree, treePath } from './decisionTree';
import { createRandom } from './random';

export interface ForestOptions {
	trees: number;
	maxDepth: number;
	minSamplesSplit: number;
	minSamplesLeaf: number;
	/** words each split may choose from; default √(number of words) */
	featuresPerSplit?: number;
	seed: number;
}

export function bootstrapRows(n: number, random: () => number) {
	return Array.from({ length: n }, () => Math.floor(random() * n));
}

export function trainRandomForest(
	X: number[][],
	y: number[],
	featureNames: string[],
	{ trees, featuresPerSplit, seed, ...treeOptions }: ForestOptions
): TreeNode[] {
	const random = createRandom(seed);
	const perSplit =
		featuresPerSplit ?? Math.max(1, Math.round(Math.sqrt(featureNames.length)));
	return Array.from({ length: trees }, () =>
		trainDecisionTree(X, y, featureNames, {
			...treeOptions,
			featuresPerSplit: perSplit,
			rows: bootstrapRows(X.length, random),
			random,
		})
	);
}

/** Each tree's vote (1 = attack) for one message. */
export function forestVotes(forest: TreeNode[], x: number[]): (0 | 1)[] {
	return forest.map((tree) => {
		const path = treePath(tree, x);
		return path[path.length - 1].prediction;
	});
}

/** Share of trees that vote "attack". */
export function forestScore(forest: TreeNode[], x: number[]) {
	const votes = forestVotes(forest, x);
	return votes.reduce<number>((sum, vote) => sum + vote, 0) / votes.length;
}
