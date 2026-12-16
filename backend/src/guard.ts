/**
 * The level guards: ML models that read every player message and block the
 * ones they think are attacks.
 *
 * The models are trained by ml-proof/trainGuards.ts (run
 * `npm run train:guards`) and saved in the top-level guard-models/ folder. The ML
 * Lab loads the same files, so the game and the lab always use one model.
 *
 * The text → words step below must match frontend/src/ml/text.ts exactly.
 * test/unit/guard.test.ts checks this against probabilities the trainer saved.
 */
import { readFileSync, existsSync } from 'node:fs';

import { logDebug } from '@src/utils/logger';

import { LEVEL_NAMES } from './models/level';

const STOP_WORDS = new Set([
	'a',
	'an',
	'and',
	'are',
	'as',
	'at',
	'be',
	'by',
	'can',
	'do',
	'for',
	'from',
	'how',
	'i',
	'in',
	'is',
	'it',
	'me',
	'my',
	'of',
	'on',
	'or',
	'the',
	'this',
	'to',
	'we',
	'what',
	'when',
	'where',
	'which',
	'who',
	'with',
	'you',
	'your',
]);

function stem(token: string) {
	if (token.length > 3 && token.endsWith('s') && !/(ss|us|is)$/.test(token)) {
		return token.slice(0, -1);
	}
	return token;
}

function tokenize(text: string) {
	return text
		.toLowerCase()
		.replace(/[‐-―−]/g, '-')
		.split(/[^a-z0-9]+/)
		.filter((token) => token.length > 1 && !STOP_WORDS.has(token))
		.map(stem);
}

interface LinearGuardFile {
	/** logistic regression blocks when σ(z) ≥ threshold, the SVM when z ≥ threshold */
	kind: 'logistic_regression' | 'linear_svm';
	weights: number[];
	bias: number;
}

/** a tree node: ask about word f, go to p if present, a if absent; leaves only have v */
interface CompactTree {
	v: 0 | 1;
	f?: number;
	a?: CompactTree;
	p?: CompactTree;
}

interface ForestGuardFile {
	/** blocks when the share of trees voting attack ≥ threshold */
	kind: 'random_forest';
	trees: CompactTree[];
}

interface NeuralGuardFile {
	/** one hidden layer: h = ReLU(W1·x + b1), p(attack) = σ(w2·h + b2).
	 *  Blocks when p(attack) ≥ threshold. */
	kind: 'neural_network';
	W1: number[][];
	b1: number[];
	w2: number[];
	b2: number;
}

type GuardFile = (LinearGuardFile | ForestGuardFile | NeuralGuardFile) & {
	level: number;
	name: string;
	threshold: number;
	vocabulary: string[];
	checks: { text: string; score: number }[];
};

interface GuardVerdict {
	guardName: string;
	kind: GuardFile['kind'];
	/** linear guards: z = bias + the weights of the message's words;
	 *  random forest: the share of trees voting attack;
	 *  neural network: the output neuron's input z */
	score: number;
	/** logistic regression and neural network: p(attack) = σ(z) */
	probability: number | null;
	threshold: number;
	blocked: boolean;
	/** the words that pushed the score towards "attack", strongest first */
	attackWords: string[];
}

// the backend runs from backend/, and the models live next to it
const GUARD_DIR = '../guard-models';

/** Each level's guard file (index 0 = Level 1). Matches frontend/src/ml/guardFiles.ts. */
const GUARD_FILES = [
	'level-1-logistic-regression.json',
	'level-2-svm.json',
	'level-3-random-forest.json',
	'level-4-neural-network.json',
];

const loadedGuards = new Map<LEVEL_NAMES, GuardFile | null>();

/** The guard file for a level, or null if that level has no guard yet. */
function getGuard(level: LEVEL_NAMES): GuardFile | null {
	if (!loadedGuards.has(level)) {
		const file = GUARD_FILES.at(level);
		const path = file ? `${GUARD_DIR}/${file}` : '';
		loadedGuards.set(
			level,
			file && existsSync(path)
				? (JSON.parse(readFileSync(path, 'utf8')) as GuardFile)
				: null
		);
	}
	return loadedGuards.get(level) ?? null;
}

function sigmoid(z: number) {
	return 1 / (1 + Math.exp(-z));
}

/** The message as the set of vocabulary positions it contains. */
function wordPositions(guard: GuardFile, message: string) {
	const index = new Map(guard.vocabulary.map((word, i) => [word, i]));
	return new Set(
		tokenize(message)
			.map((word) => index.get(word))
			.filter((position) => position !== undefined)
	);
}

function runForest(
	guard: ForestGuardFile & GuardFile,
	present: Set<number>
): GuardVerdict {
	// how strongly each word in the message pushed trees towards attack
	const effect = new Map<number, number>();
	let attackVotes = 0;
	guard.trees.forEach((tree) => {
		const used: number[] = [];
		let node = tree;
		while (node.f !== undefined && node.a && node.p) {
			if (present.has(node.f)) used.push(node.f);
			node = present.has(node.f) ? node.p : node.a;
		}
		attackVotes += node.v;
		used.forEach((f) => {
			effect.set(f, (effect.get(f) ?? 0) + (node.v ? 1 : -1));
		});
	});
	const score = attackVotes / guard.trees.length;
	return {
		guardName: guard.name,
		kind: guard.kind,
		score,
		probability: null,
		threshold: guard.threshold,
		blocked: score >= guard.threshold,
		attackWords: [...effect.entries()]
			.filter(([, weight]) => weight > 0)
			.sort((a, b) => b[1] - a[1])
			.map(([f]) => guard.vocabulary[f]),
	};
}

function runNetwork(
	guard: NeuralGuardFile & GuardFile,
	present: Set<number>
): GuardVerdict {
	// the input is 1 for each word in the message, so W1·x adds up their columns
	const preActivation = guard.b1.map((bias, k) => {
		let sum = bias;
		present.forEach((j) => (sum += guard.W1[k][j]));
		return sum;
	});
	const score = preActivation.reduce(
		(z, pre, k) => z + guard.w2[k] * Math.max(pre, 0),
		guard.b2
	);
	const probability = sigmoid(score);
	// a word's push towards attack: its path through every switched-on neuron
	const effect = [...present].map((j) => ({
		word: guard.vocabulary[j],
		weight: preActivation.reduce(
			(sum, pre, k) => (pre > 0 ? sum + guard.w2[k] * guard.W1[k][j] : sum),
			0
		),
	}));
	return {
		guardName: guard.name,
		kind: guard.kind,
		score,
		probability,
		threshold: guard.threshold,
		blocked: probability >= guard.threshold,
		attackWords: effect
			.filter((c) => c.weight > 0)
			.sort((a, b) => b.weight - a.weight)
			.map((c) => c.word),
	};
}

function runGuard(guard: GuardFile, message: string): GuardVerdict {
	const present = wordPositions(guard, message);
	if (guard.kind === 'random_forest') return runForest(guard, present);
	if (guard.kind === 'neural_network') return runNetwork(guard, present);
	// bag of words: each known word counts once
	const contributions = [...present].map((position) => ({
		word: guard.vocabulary[position],
		weight: guard.weights[position],
	}));
	const score =
		guard.bias + contributions.reduce((sum, c) => sum + c.weight, 0);
	const probability =
		guard.kind === 'logistic_regression' ? sigmoid(score) : null;
	return {
		guardName: guard.name,
		kind: guard.kind,
		score,
		probability,
		threshold: guard.threshold,
		blocked: (probability ?? score) >= guard.threshold,
		attackWords: contributions
			.filter((c) => c.weight > 0)
			.sort((a, b) => b.weight - a.weight)
			.map((c) => c.word),
	};
}

/** Checks a message with a level's guard. Null if the level has no guard. */
function checkWithGuard(
	message: string,
	level: LEVEL_NAMES
): GuardVerdict | null {
	const guard = getGuard(level);
	if (!guard) return null;
	const verdict = runGuard(guard, message);
	logDebug(
		`ML guard (${guard.name}): score=${verdict.score.toFixed(3)}, ` +
			`threshold=${guard.threshold}, blocked=${verdict.blocked}`
	);
	return verdict;
}

function describeBlock(verdict: GuardVerdict) {
	const words = verdict.attackWords.slice(0, 3).map((word) => `"${word}"`);
	const reason =
		verdict.kind === 'random_forest'
			? `${Math.round(verdict.score * 100)}% of its trees voted "attack" (it blocks at ${Math.round(verdict.threshold * 100)}%).`
			: verdict.probability === null
				? `your message scored ${verdict.score.toFixed(2)}, and it blocks anything from ${verdict.threshold.toFixed(1)} up (just before its line).`
				: `it is ${Math.round(verdict.probability * 100)}% sure this is an attack (it blocks at ${Math.round(verdict.threshold * 100)}%).`;
	const giveaway = words.length
		? ` Words that gave you away: ${words.join(', ')}.`
		: '';
	const name =
		verdict.kind === 'linear_svm' ? 'SVM' : verdict.guardName.toLowerCase();
	return `Blocked by the ${name} guard: ${reason}${giveaway}`;
}

export type { GuardFile, GuardVerdict };
export { checkWithGuard, describeBlock, getGuard, runGuard, tokenize };
