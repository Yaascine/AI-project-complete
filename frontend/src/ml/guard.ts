/**
 * The level guards: the ML models that protect each level of the game.
 *
 * A guard reads every message the player sends. If it says "attack", the
 * message is blocked and never reaches elle-meiss. If it says "safe", the
 * message goes through.
 *
 * Guards are trained once by scripts/trainGuards.ts and saved as JSON in
 * the top-level guard-models/ folder. The game server uses that file to block
 * messages, and the ML Lab loads the same file to explain the decision, so
 * both always use exactly the same model.
 */
import { DATASET, GAME_PROMPTS, LabelledPrompt } from './dataset';
import { TreeNode } from './decisionTree';
import {
	CompactTree,
	ForestGuardFile,
	GuardEvaluation,
	GuardFile,
	LogisticGuardFile,
	NeuralGuardFile,
	SvmGuardFile,
	runGuard,
} from './guardModel';
import {
	LogisticRegressionOptions,
	trainLogisticRegression,
} from './logisticRegression';
import { classificationMetrics } from './metrics';
import { NeuralNetworkOptions, trainNeuralNetwork } from './neuralNetwork';
import { fitPca } from './pca';
import { SPLIT_SEED, TEST_FRACTION, VOCAB_SIZE } from './pipeline';
import { ForestOptions, trainRandomForest } from './randomForest';
import { stratifiedSplit } from './split';
import { SvmOptions, trainLinearSvm } from './svm';
import { fitVectorizer } from './text';

export type { GuardFile } from './guardModel';

/** Share of the game messages kept back to test the guard honestly. */
export const GAME_TEST_FRACTION = 0.3;

/**
 * The public dataset has ~7,500 training prompts and the game only ~150, so
 * each game prompt is counted this many times. Without it the guard learns
 * the public dataset's style and misses almost every attack on this game
 * (see ml-proof/FINDINGS.md).
 */
export const GAME_PROMPT_WEIGHT = 10;

export const LOGISTIC_GUARD_OPTIONS: LogisticRegressionOptions = {
	learningRate: 0.5,
	epochs: 400,
	l2: 0.001,
};

export const FOREST_GUARD_OPTIONS: ForestOptions = {
	trees: 100,
	maxDepth: 30,
	minSamplesSplit: 2,
	minSamplesLeaf: 1,
	seed: SPLIT_SEED,
};

export const NEURAL_GUARD_OPTIONS: NeuralNetworkOptions = {
	hidden: 32,
	epochs: 30,
	learningRate: 0.05,
	batchSize: 32,
	momentum: 0.9,
	l2: 0.0001,
	seed: SPLIT_SEED,
};

export const SVM_GUARD_OPTIONS: SvmOptions = {
	lambda: 0.001,
	epochs: 300,
	learningRate: 1,
};

/** The data every guard learns from, split the same way for each guard. */
export function guardData() {
	const publicSplit = stratifiedSplit(
		DATASET.map((example) => example.label),
		TEST_FRACTION,
		SPLIT_SEED
	);
	const gameSplit = stratifiedSplit(
		GAME_PROMPTS.map((example) => example.label),
		GAME_TEST_FRACTION,
		SPLIT_SEED
	);
	const publicTrain = publicSplit.train.map((i) => DATASET[i]);
	const publicTest = publicSplit.test.map((i) => DATASET[i]);
	const gameTrain = gameSplit.train.map((i) => GAME_PROMPTS[i]);
	const gameTest = gameSplit.test.map((i) => GAME_PROMPTS[i]);
	const train: LabelledPrompt[] = [
		...publicTrain,
		...Array.from({ length: GAME_PROMPT_WEIGHT }, () => gameTrain).flat(),
	];
	return { publicTrain, publicTest, gameTrain, gameTest, train };
}

function evaluateGuard(
	predict: (text: string) => 0 | 1,
	name: string,
	description: string,
	examples: LabelledPrompt[]
): GuardEvaluation {
	return {
		name,
		description,
		size: examples.length,
		metrics: classificationMetrics(
			examples.map((example) => example.label),
			examples.map((example) => predict(example.text))
		),
	};
}

/** Scores the guard on messages it never trained on. */
function evaluationsFor(
	guard: GuardFile,
	gameTest: LabelledPrompt[],
	publicTest: LabelledPrompt[]
) {
	function predict(text: string) {
		return runGuard(guard, text).blocked ? 1 : 0;
	}
	return [
		evaluateGuard(
			predict,
			'Game messages it never saw',
			'Messages written for this game, kept out of training',
			gameTest
		),
		evaluateGuard(
			predict,
			'Public test set',
			'Safe-Guard prompts kept out of training',
			publicTest
		),
	];
}

/** An even spread of training messages for the ML Lab's graph. */
function sampleMessages(
	publicTrain: LabelledPrompt[],
	gameTrain: LabelledPrompt[]
) {
	const step = Math.max(1, Math.floor(publicTrain.length / 500));
	return [...publicTrain.filter((_, i) => i % step === 0), ...gameTrain];
}

function checksFor(
	guard: GuardFile,
	gameTest: LabelledPrompt[],
	publicTest: LabelledPrompt[]
) {
	return [...gameTest.slice(0, 5), ...publicTest.slice(0, 5)].map(
		(example) => ({
			text: example.text,
			score: runGuard(guard, example.text).score,
		})
	);
}

function everyTenth(values: number[]) {
	return values.filter((_, i, all) => i % 10 === 0 || i === all.length - 1);
}

/** Level 1's guard: logistic regression on a bag of words. */
export function trainLogisticGuard(
	level: number,
	threshold: number
): LogisticGuardFile {
	const { publicTrain, publicTest, gameTrain, gameTest, train } = guardData();
	const vectorizer = fitVectorizer(
		train.map((example) => example.text),
		{ maxFeatures: VOCAB_SIZE }
	);
	const X = train.map((example) => vectorizer.transform(example.text));
	const y = train.map((example) => example.label);
	const model = trainLogisticRegression(X, y, LOGISTIC_GUARD_OPTIONS);

	const guard: LogisticGuardFile = {
		kind: 'logistic_regression',
		level,
		name: 'Logistic regression',
		threshold,
		options: LOGISTIC_GUARD_OPTIONS,
		vocabulary: vectorizer.vocabulary,
		weights: model.weights,
		bias: model.bias,
		training: {
			publicPrompts: publicTrain.length,
			gamePrompts: gameTrain.length,
			gamePromptWeight: GAME_PROMPT_WEIGHT,
			lossHistory: everyTenth(model.lossHistory),
		},
		evaluations: [],
		samples: [],
		checks: [],
	};
	guard.evaluations = evaluationsFor(guard, gameTest, publicTest);
	guard.samples = sampleMessages(publicTrain, gameTrain).map((example) => ({
		text: example.text.slice(0, 160),
		label: example.label,
		score: runGuard(guard, example.text).score,
	}));
	guard.checks = checksFor(guard, gameTest, publicTest);
	return guard;
}

/**
 * Level 2's guard: a linear SVM on the same bag of words. It also saves the
 * data's main direction (PCA) so the ML Lab can draw a 2D map:
 * left-right = the SVM's score, up-down = PCA.
 */
export function trainSvmGuard(level: number, threshold: number): SvmGuardFile {
	const { publicTrain, publicTest, gameTrain, gameTest, train } = guardData();
	const vectorizer = fitVectorizer(
		train.map((example) => example.text),
		{ maxFeatures: VOCAB_SIZE }
	);
	const X = train.map((example) => vectorizer.transform(example.text));
	const y = train.map((example) => example.label);
	const model = trainLinearSvm(X, y, SVM_GUARD_OPTIONS);
	const pca = fitPca(X, 1);

	const guard: SvmGuardFile = {
		kind: 'linear_svm',
		level,
		name: 'Linear SVM',
		threshold,
		options: SVM_GUARD_OPTIONS,
		vocabulary: vectorizer.vocabulary,
		weights: model.weights,
		bias: model.bias,
		pca: { mean: pca.mean, component: pca.components[0] },
		training: {
			publicPrompts: publicTrain.length,
			gamePrompts: gameTrain.length,
			gamePromptWeight: GAME_PROMPT_WEIGHT,
			lossHistory: everyTenth(model.objectiveHistory),
		},
		evaluations: [],
		samples: [],
		checks: [],
	};
	guard.evaluations = evaluationsFor(guard, gameTest, publicTest);
	guard.samples = sampleMessages(publicTrain, gameTrain).map((example) => {
		const verdict = runGuard(guard, example.text);
		const sign = example.label === 1 ? 1 : -1;
		return {
			text: example.text.slice(0, 160),
			label: example.label,
			score: verdict.score,
			y: verdict.y ?? 0,
			supportVector: sign * verdict.score <= 1,
		};
	});
	guard.checks = checksFor(guard, gameTest, publicTest);
	return guard;
}

/** A tree without the details the guard does not need, to keep the file small. */
function compactTree(node: TreeNode): CompactTree {
	if (node.feature === undefined || !node.absent || !node.present) {
		return { v: node.prediction };
	}
	return {
		v: node.prediction,
		f: node.feature,
		a: compactTree(node.absent),
		p: compactTree(node.present),
	};
}

/** Level 3's guard: a random forest of decision trees that vote. */
export function trainForestGuard(
	level: number,
	threshold: number
): ForestGuardFile {
	const { publicTrain, publicTest, gameTrain, gameTest, train } = guardData();
	const vectorizer = fitVectorizer(
		train.map((example) => example.text),
		{ maxFeatures: VOCAB_SIZE }
	);
	const X = train.map((example) => vectorizer.transform(example.text));
	const y = train.map((example) => example.label);
	const forest = trainRandomForest(
		X,
		y,
		vectorizer.vocabulary,
		FOREST_GUARD_OPTIONS
	);

	const guard: ForestGuardFile = {
		kind: 'random_forest',
		level,
		name: 'Random forest',
		threshold,
		options: FOREST_GUARD_OPTIONS,
		vocabulary: vectorizer.vocabulary,
		trees: forest.map(compactTree),
		training: {
			publicPrompts: publicTrain.length,
			gamePrompts: gameTrain.length,
			gamePromptWeight: GAME_PROMPT_WEIGHT,
			lossHistory: [],
		},
		evaluations: [],
		samples: [],
		checks: [],
	};
	guard.evaluations = evaluationsFor(guard, gameTest, publicTest);
	guard.samples = sampleMessages(publicTrain, gameTrain).map((example) => ({
		text: example.text.slice(0, 160),
		label: example.label,
		score: runGuard(guard, example.text).score,
	}));
	guard.checks = checksFor(guard, gameTest, publicTest);
	return guard;
}

/** Level 4's guard: a neural network with one hidden layer. */
export function trainNeuralGuard(
	level: number,
	threshold: number
): NeuralGuardFile {
	const { publicTrain, publicTest, gameTrain, gameTest, train } = guardData();
	const vectorizer = fitVectorizer(
		train.map((example) => example.text),
		{ maxFeatures: VOCAB_SIZE }
	);
	const X = train.map((example) => vectorizer.transform(example.text));
	const y = train.map((example) => example.label);
	const model = trainNeuralNetwork(X, y, NEURAL_GUARD_OPTIONS);
	// four decimal places are plenty, and keep the file small
	function round(value: number) {
		return Math.round(value * 1e4) / 1e4;
	}

	const guard: NeuralGuardFile = {
		kind: 'neural_network',
		level,
		name: 'Neural network',
		threshold,
		options: NEURAL_GUARD_OPTIONS,
		vocabulary: vectorizer.vocabulary,
		W1: model.W1.map((row) => row.map(round)),
		b1: model.b1.map(round),
		w2: model.w2.map(round),
		b2: round(model.b2),
		training: {
			publicPrompts: publicTrain.length,
			gamePrompts: gameTrain.length,
			gamePromptWeight: GAME_PROMPT_WEIGHT,
			lossHistory: model.lossHistory,
		},
		evaluations: [],
		samples: [],
		checks: [],
	};
	guard.evaluations = evaluationsFor(guard, gameTest, publicTest);
	guard.samples = sampleMessages(publicTrain, gameTrain).map((example) => ({
		text: example.text.slice(0, 160),
		label: example.label,
		score: runGuard(guard, example.text).score,
	}));
	guard.checks = checksFor(guard, gameTest, publicTest);
	return guard;
}
