/**
 * A trained level guard and how it reaches its verdict. Kept apart from the
 * training code (guard.ts) so the ML Lab can run a guard without loading the
 * training pipeline. backend/src/guard.ts does the same maths on the server.
 *
 * Both guards are linear: score z = b + the weights of the words in the
 * message. They differ in how they were trained and how z becomes a verdict.
 */
import { dot, sigmoid } from './linear';
import { LogisticRegressionOptions } from './logisticRegression';
import { ClassificationMetrics } from './metrics';
import { NeuralNetworkOptions, forward } from './neuralNetwork';
import { ForestOptions } from './randomForest';
import { SvmOptions } from './svm';
import { tokenize } from './text';

export interface GuardEvaluation {
	name: string;
	description: string;
	size: number;
	metrics: ClassificationMetrics;
}

/** One example message from the training data, with the guard's score. */
export interface GuardSample {
	text: string;
	label: 0 | 1;
	score: number;
	/** SVM only: position on the second axis of the map (PCA) */
	y?: number;
	/** SVM only: on or inside the margin */
	supportVector?: boolean;
}

interface GuardFileBase {
	level: number;
	name: string;
	vocabulary: string[];
	evaluations: GuardEvaluation[];
	/** a sample of training messages, to draw on the ML Lab's graph */
	samples: GuardSample[];
	/** messages with the score the trainer computed, to check the server gets the same */
	checks: { text: string; score: number }[];
	training: {
		publicPrompts: number;
		gamePrompts: number;
		gamePromptWeight: number;
		/** the loss (or SVM objective) during training */
		lossHistory: number[];
	};
}

/** Level 1: logistic regression. Blocks when p(attack) = σ(z) ≥ threshold. */
export interface LogisticGuardFile extends GuardFileBase {
	kind: 'logistic_regression';
	weights: number[];
	bias: number;
	threshold: number;
	options: LogisticRegressionOptions;
}

/** Level 2: linear SVM. Blocks when the score z ≥ threshold. */
export interface SvmGuardFile extends GuardFileBase {
	kind: 'linear_svm';
	weights: number[];
	bias: number;
	threshold: number;
	options: SvmOptions;
	/** the main direction of the data (PCA), used as the map's up-down axis */
	pca: { mean: number[]; component: number[] };
}

/**
 * One tree of the forest, saved compactly: a question node asks about word
 * `f` and goes to `p` if the word is present, `a` if absent. A leaf only has
 * its answer `v` (1 = attack).
 */
export interface CompactTree {
	v: 0 | 1;
	f?: number;
	a?: CompactTree;
	p?: CompactTree;
}

/** Level 3: random forest. Blocks when the share of trees voting attack ≥ threshold. */
export interface ForestGuardFile extends GuardFileBase {
	kind: 'random_forest';
	threshold: number;
	options: ForestOptions;
	trees: CompactTree[];
}

/** Level 4: a neural network with one hidden layer. Blocks when p(attack) ≥ threshold. */
export interface NeuralGuardFile extends GuardFileBase {
	kind: 'neural_network';
	threshold: number;
	options: NeuralNetworkOptions;
	W1: number[][];
	b1: number[];
	w2: number[];
	b2: number;
}

export type GuardFile =
	| LogisticGuardFile
	| SvmGuardFile
	| ForestGuardFile
	| NeuralGuardFile;

/** The questions one tree asks about a message, and its vote. */
export function walkTree(tree: CompactTree, x: number[]) {
	const asked: { feature: number; present: boolean }[] = [];
	let node = tree;
	while (node.f !== undefined && node.a && node.p) {
		const present = x[node.f] > 0.5;
		asked.push({ feature: node.f, present });
		node = present ? node.p : node.a;
	}
	return { asked, vote: node.v };
}

/** How the guard reached its verdict for one message. */
export interface GuardVerdict {
	/** every word of the message, and whether the guard knows it */
	words: { word: string; known: boolean }[];
	/** the known words that changed the score, largest effect first */
	contributions: { word: string; weight: number }[];
	bias: number;
	/** z = bias + sum of the contributions */
	score: number;
	/** logistic regression only: p(attack) = σ(z) */
	probability: number | null;
	threshold: number;
	blocked: boolean;
	/** SVM only: where the message sits on the map's up-down axis */
	y: number | null;
	/** random forest only: each tree's vote (1 = attack) */
	votes: (0 | 1)[] | null;
	/** neural network only: each hidden neuron's output */
	hidden: number[] | null;
}

/** The message as a bag of words: x_j = 1 if word j is in it. */
function vectorise(guard: GuardFile, text: string) {
	const index = new Map(guard.vocabulary.map((word, i) => [word, i]));
	const tokens = tokenize(text);
	const x = new Array<number>(guard.vocabulary.length).fill(0);
	tokens.forEach((token) => {
		const position = index.get(token);
		if (position !== undefined) x[position] = 1;
	});
	const words = tokens.map((word) => ({ word, known: index.has(word) }));
	return { x, words };
}

function runForest(guard: ForestGuardFile, text: string): GuardVerdict {
	const { x, words } = vectorise(guard, text);
	const walks = guard.trees.map((tree) => walkTree(tree, x));
	const votes = walks.map((walk) => walk.vote);
	const score = votes.reduce<number>((sum, v) => sum + v, 0) / votes.length;
	// a word in the message "counts" for each tree that asked about it:
	// towards attack if that tree voted attack, towards safe if not
	const effect = new Map<number, number>();
	walks.forEach(({ asked, vote }) => {
		asked
			.filter((question) => question.present)
			.forEach(({ feature }) => {
				effect.set(
					feature,
					(effect.get(feature) ?? 0) + (vote ? 1 : -1) / walks.length
				);
			});
	});
	const contributions = [...effect.entries()]
		.map(([feature, weight]) => ({
			word: guard.vocabulary[feature],
			weight,
		}))
		.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
	return {
		words,
		contributions,
		bias: 0,
		score,
		probability: null,
		threshold: guard.threshold,
		blocked: score >= guard.threshold,
		y: null,
		votes,
		hidden: null,
	};
}

function runNetwork(guard: NeuralGuardFile, text: string): GuardVerdict {
	const { x, words } = vectorise(guard, text);
	const pass = forward(guard, x);
	// a word's effect on the output: its path through every switched-on neuron
	const contributions = guard.vocabulary
		.map((word, j) => ({
			word,
			weight: pass.preActivation.reduce(
				(sum, pre, k) => (pre > 0 ? sum + guard.w2[k] * guard.W1[k][j] : sum),
				0
			),
		}))
		.filter((_, j) => x[j] === 1)
		.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
	return {
		words,
		contributions,
		bias: guard.b2,
		score: pass.z,
		probability: pass.probability,
		threshold: guard.threshold,
		blocked: pass.probability >= guard.threshold,
		y: null,
		votes: null,
		hidden: pass.hidden,
	};
}

/** Runs a guard on one message, step by step. */
export function runGuard(guard: GuardFile, text: string): GuardVerdict {
	if (guard.kind === 'random_forest') return runForest(guard, text);
	if (guard.kind === 'neural_network') return runNetwork(guard, text);
	const { x, words } = vectorise(guard, text);
	const contributions = guard.vocabulary
		.map((word, j) => ({ word, weight: guard.weights[j] }))
		.filter((_, j) => x[j] === 1)
		.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
	const score =
		guard.bias + contributions.reduce((sum, c) => sum + c.weight, 0);
	if (guard.kind === 'logistic_regression') {
		const probability = sigmoid(score);
		return {
			words,
			contributions,
			bias: guard.bias,
			score,
			probability,
			threshold: guard.threshold,
			blocked: probability >= guard.threshold,
			y: null,
			votes: null,
			hidden: null,
		};
	}
	return {
		words,
		contributions,
		bias: guard.bias,
		score,
		probability: null,
		threshold: guard.threshold,
		blocked: score >= guard.threshold,
		y: pcaCoordinate(guard.pca, x),
		votes: null,
		hidden: null,
	};
}

export function pcaCoordinate(
	pca: { mean: number[]; component: number[] },
	x: number[]
) {
	return dot(
		pca.component,
		x.map((value, j) => value - pca.mean[j])
	);
}
