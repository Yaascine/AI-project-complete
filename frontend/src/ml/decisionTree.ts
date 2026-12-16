/**
 * Lesson 8: decision tree (CART) with Gini impurity.
 *
 *   Gini(S) = 1 − Σ_k p_k²
 *   gain    = Gini(parent) − (|L|/|S|) Gini(L) − (|R|/|S|) Gini(R)
 *
 * Features are binary (word present or not), so each split asks
 * "does the prompt contain word j?". Ties go to the lowest feature index.
 */
import { shuffled } from './random';

export interface TreeNode {
	id: string;
	samples: number;
	counts: [number, number];
	gini: number;
	prediction: 0 | 1;
	feature?: number;
	featureName?: string;
	gain?: number;
	/** branch taken when the word is absent */
	absent?: TreeNode;
	/** branch taken when the word is present */
	present?: TreeNode;
}

export interface TreeOptions {
	maxDepth: number;
	minSamplesSplit: number;
	minSamplesLeaf: number;
	/** random forest: try only this many random words at each split */
	featuresPerSplit?: number;
	/** random forest: train on these rows (a bootstrap sample, repeats allowed) */
	rows?: number[];
	/** random numbers for featuresPerSplit (seeded, so training is repeatable) */
	random?: () => number;
}

export function gini(counts: readonly number[]) {
	const total = counts.reduce((a, b) => a + b, 0);
	if (total === 0) return 0;
	return 1 - counts.reduce((sum, c) => sum + (c / total) ** 2, 0);
}

function countLabels(y: number[], indices: number[]): [number, number] {
	const counts: [number, number] = [0, 0];
	indices.forEach((i) => counts[y[i] === 1 ? 1 : 0]++);
	return counts;
}

function isLeaf(node: TreeNode) {
	return node.feature === undefined;
}

/**
 * CART tree with Gini impurity. After growing, any question whose two
 * branches give the same answer is merged into one answer box.
 */
export function trainDecisionTree(
	X: number[][],
	y: number[],
	featureNames: string[],
	{
		maxDepth,
		minSamplesSplit,
		minSamplesLeaf,
		featuresPerSplit,
		rows,
		random = Math.random,
	}: TreeOptions
): TreeNode {
	const allFeatures = Array.from({ length: X[0]?.length ?? 0 }, (_, j) => j);
	/** the words this split may ask about: all of them, or a random few */
	function candidateFeatures() {
		if (!featuresPerSplit || featuresPerSplit >= allFeatures.length) {
			return allFeatures;
		}
		return shuffled(allFeatures, random)
			.slice(0, featuresPerSplit)
			.sort((a, b) => a - b);
	}

	function build(indices: number[], depth: number, id: string): TreeNode {
		const counts = countLabels(y, indices);
		const node: TreeNode = {
			id,
			samples: indices.length,
			counts,
			gini: gini(counts),
			prediction: counts[1] > counts[0] ? 1 : 0,
		};
		if (
			depth >= maxDepth ||
			indices.length < minSamplesSplit ||
			node.gini === 0
		) {
			return node;
		}
		let bestFeature = -1;
		let bestGain = 1e-12;
		let bestSplit: { absent: number[]; present: number[] } | null = null;
		for (const j of candidateFeatures()) {
			const absent: number[] = [];
			const present: number[] = [];
			indices.forEach((i) => (X[i][j] > 0.5 ? present : absent).push(i));
			if (absent.length < minSamplesLeaf || present.length < minSamplesLeaf)
				continue;
			const weighted =
				(absent.length / indices.length) * gini(countLabels(y, absent)) +
				(present.length / indices.length) * gini(countLabels(y, present));
			const gain = node.gini - weighted;
			if (gain > bestGain) {
				bestGain = gain;
				bestFeature = j;
				bestSplit = { absent, present };
			}
		}
		if (!bestSplit) return node;
		const absent = build(bestSplit.absent, depth + 1, `${id}0`);
		const present = build(bestSplit.present, depth + 1, `${id}1`);
		// a question whose yes and no both end in the same answer changes
		// nothing, so keep this node as a single answer instead
		if (
			isLeaf(absent) &&
			isLeaf(present) &&
			absent.prediction === present.prediction
		) {
			return node;
		}
		node.feature = bestFeature;
		node.featureName = featureNames[bestFeature];
		node.gain = bestGain;
		node.absent = absent;
		node.present = present;
		return node;
	}
	return build(rows ?? X.map((_, i) => i), 0, 'n');
}

/** The nodes a prompt visits from the root to its leaf. */
export function treePath(root: TreeNode, x: number[]): TreeNode[] {
	const path = [root];
	let node = root;
	while (node.feature !== undefined && node.absent && node.present) {
		node = x[node.feature] > 0.5 ? node.present : node.absent;
		path.push(node);
	}
	return path;
}

export function treePredict(root: TreeNode, x: number[]) {
	const path = treePath(root, x);
	return path[path.length - 1].prediction;
}

/** Fraction of attack prompts in the leaf, used as a score for ROC. */
export function treeScore(root: TreeNode, x: number[]) {
	const path = treePath(root, x);
	const leaf = path[path.length - 1];
	return leaf.counts[1] / leaf.samples;
}

export function countTreeNodes(root: TreeNode): number {
	return (
		1 +
		(root.absent ? countTreeNodes(root.absent) : 0) +
		(root.present ? countTreeNodes(root.present) : 0)
	);
}

export function treeDepth(root: TreeNode): number {
	if (!root.absent || !root.present) return 0;
	return 1 + Math.max(treeDepth(root.absent), treeDepth(root.present));
}
