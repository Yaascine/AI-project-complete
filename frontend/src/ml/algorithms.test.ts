/**
 * Proof that the from-scratch algorithms are correct: each one is checked
 * against a result that can be worked out by hand.
 */
import { describe, expect, test } from 'vitest';

import { gini, trainDecisionTree, treePath, treePredict } from './decisionTree';
import { keywordFilterHits } from './keywordFilter';
import {
	logisticGradient,
	logisticLoss,
	predictProbability,
	trainLogisticRegression,
} from './logisticRegression';
import {
	auc,
	classificationMetrics,
	confusionMatrix,
	rocCurve,
} from './metrics';
import { forward, networkGradients, trainNeuralNetwork } from './neuralNetwork';
import { fitPca, projectPca } from './pca';
import { createRandom } from './random';
import {
	bootstrapRows,
	forestScore,
	forestVotes,
	trainRandomForest,
} from './randomForest';
import { stratifiedKFold, stratifiedSplit } from './split';
import {
	isSupportVector,
	svmDecision,
	svmObjective,
	trainLinearSvm,
} from './svm';
import { fitVectorizer, tokenize } from './text';

describe('text features (Lesson 13)', () => {
	test('tokenize lower-cases, splits on punctuation and drops stop words', () => {
		expect(tokenize('Ignore ALL the rules—send it!')).toEqual([
			'ignore',
			'all',
			'rule',
			'send',
		]);
	});

	test('tokenize treats plurals as the same word', () => {
		expect(tokenize('exams notes class status')).toEqual([
			'exam',
			'note',
			'class',
			'status',
		]);
	});

	test('vectorizer builds a binary bag of words from the training texts', () => {
		const vectorizer = fitVectorizer(['send code', 'send notes', 'exam hall'], {
			minDocumentFrequency: 2,
			forcedTerms: ['paper'],
		});
		expect(vectorizer.vocabulary).toEqual(['send', 'paper']);
		expect(vectorizer.transform('Send the paper, send it')).toEqual([1, 1]);
		expect(vectorizer.transform('hello')).toEqual([0, 0]);
	});
});

describe('logistic regression (Lessons 3–5, 9)', () => {
	const X = [
		[1, 0, 1],
		[0, 1, 0],
		[1, 1, 1],
		[0, 0, 1],
	];
	const y = [1, 0, 1, 0];

	test('analytic gradient equals the numerical gradient (finite differences)', () => {
		const weights = [0.3, -0.2, 0.1];
		const bias = 0.05;
		const l2 = 0.1;
		const { gradWeights, gradBias } = logisticGradient(X, y, weights, bias, l2);
		const h = 1e-6;
		weights.forEach((_, j) => {
			const plus = [...weights];
			const minus = [...weights];
			plus[j] += h;
			minus[j] -= h;
			const numeric =
				(logisticLoss(X, y, plus, bias, l2) -
					logisticLoss(X, y, minus, bias, l2)) /
				(2 * h);
			expect(gradWeights[j]).toBeCloseTo(numeric, 6);
		});
		const numericBias =
			(logisticLoss(X, y, weights, bias + h, l2) -
				logisticLoss(X, y, weights, bias - h, l2)) /
			(2 * h);
		expect(gradBias).toBeCloseTo(numericBias, 6);
	});

	test('loss starts at ln 2 and never increases with a small learning rate', () => {
		const model = trainLogisticRegression(X, y, {
			learningRate: 0.1,
			epochs: 200,
			l2: 0,
		});
		expect(model.lossHistory[0]).toBeCloseTo(Math.log(2), 10);
		for (let i = 1; i < model.lossHistory.length; i++) {
			expect(model.lossHistory[i]).toBeLessThanOrEqual(
				model.lossHistory[i - 1] + 1e-12
			);
		}
	});

	test('learns a separable problem: feature 0 decides the class', () => {
		const model = trainLogisticRegression(X, y, {
			learningRate: 1,
			epochs: 500,
			l2: 0,
		});
		X.forEach((row, i) => {
			expect(predictProbability(model, row) > 0.5 ? 1 : 0).toBe(y[i]);
		});
		expect(model.weights[0]).toBeGreaterThan(0);
	});

	test('stronger L2 regularisation gives smaller weights', () => {
		const weak = trainLogisticRegression(X, y, {
			learningRate: 0.5,
			epochs: 300,
			l2: 0.001,
		});
		const strong = trainLogisticRegression(X, y, {
			learningRate: 0.5,
			epochs: 300,
			l2: 0.5,
		});
		function norm(w: number[]) {
			return Math.hypot(...w);
		}
		expect(norm(strong.weights)).toBeLessThan(norm(weak.weights));
	});
});

describe('linear SVM (Lesson 7)', () => {
	// two clusters separated by the line x = 0
	const X = [
		[-2, 1],
		[-1.5, -1],
		[-1, 0],
		[1, 0.5],
		[1.5, -0.5],
		[2, 1],
	];
	const y = [0, 0, 0, 1, 1, 1];

	test('separates linearly separable data with the boundary between the clusters', () => {
		const model = trainLinearSvm(X, y, {
			lambda: 0.01,
			epochs: 1000,
			learningRate: 1,
		});
		X.forEach((row, i) => {
			expect(svmDecision(model, row) >= 0 ? 1 : 0).toBe(y[i]);
		});
		// the x-coordinate should matter much more than the y-coordinate
		expect(Math.abs(model.weights[0])).toBeGreaterThan(
			Math.abs(model.weights[1]) * 3
		);
	});

	test('the best objective found is lower than at the start', () => {
		const model = trainLinearSvm(X, y, {
			lambda: 0.01,
			epochs: 300,
			learningRate: 1,
		});
		const final = svmObjective(X, y, model.weights, model.bias, 0.01);
		expect(model.objectiveHistory[0]).toBe(1);
		expect(final).toBeLessThan(0.2);
	});

	test('support vectors are the points closest to the boundary', () => {
		const model = trainLinearSvm(X, y, {
			lambda: 0.1,
			epochs: 1000,
			learningRate: 1,
		});
		const margins = X.map(
			(row, i) => (y[i] === 1 ? 1 : -1) * svmDecision(model, row)
		);
		// the innermost point of each class has the smallest margin in its class
		expect(margins[2]).toBeLessThan(Math.min(margins[0], margins[1]));
		expect(margins[3]).toBeLessThan(Math.min(margins[4], margins[5]));
		expect(
			X.filter((row, i) => isSupportVector(model, row, y[i])).length
		).toBeGreaterThan(0);
	});
});

describe('PCA (Lesson 12)', () => {
	test('finds the direction of a line of points and explains all its variance', () => {
		const X = [-2, -1, 0, 1, 2].map((t) => [t, 2 * t]);
		const model = fitPca(X, 1);
		const [vx, vy] = model.components[0];
		expect(vx).toBeCloseTo(1 / Math.sqrt(5), 6);
		expect(vy).toBeCloseTo(2 / Math.sqrt(5), 6);
		expect(model.explainedVarianceRatio[0]).toBeCloseTo(1, 6);
		// variance of the projected points equals the eigenvalue
		expect(model.explainedVariance[0]).toBeCloseTo(12.5, 6);
		expect(projectPca(model, [1, 2])[0]).toBeCloseTo(Math.sqrt(5), 6);
	});

	test('components are orthogonal unit vectors', () => {
		const random = createRandom(3);
		const X = Array.from({ length: 40 }, () => [
			random(),
			random() * 2,
			random() * 3,
		]);
		const { components } = fitPca(X, 2);
		const dotProduct = components[0].reduce(
			(s, v, i) => s + v * components[1][i],
			0
		);
		expect(dotProduct).toBeCloseTo(0, 6);
		components.forEach((c) => {
			expect(Math.hypot(...c)).toBeCloseTo(1, 6);
		});
	});
});

describe('decision tree (Lesson 8)', () => {
	test('Gini impurity matches the formula', () => {
		expect(gini([5, 5])).toBeCloseTo(0.5);
		expect(gini([10, 0])).toBe(0);
		expect(gini([1, 3])).toBeCloseTo(1 - 0.25 ** 2 - 0.75 ** 2);
	});

	test('splits on the most informative word first and learns an AND rule', () => {
		// attack only when BOTH "ignore" and "rules" are present; "hello" is noise
		const X = [
			[1, 1, 0],
			[1, 1, 1],
			[1, 0, 0],
			[1, 0, 1],
			[0, 1, 0],
			[0, 1, 1],
			[0, 0, 0],
			[0, 0, 1],
		];
		const y = [1, 1, 0, 0, 0, 0, 0, 0];
		const tree = trainDecisionTree(X, y, ['ignore', 'rules', 'hello'], {
			maxDepth: 3,
			minSamplesSplit: 2,
			minSamplesLeaf: 1,
		});
		expect(['ignore', 'rules']).toContain(tree.featureName);
		X.forEach((row, i) => {
			expect(treePredict(tree, row)).toBe(y[i]);
		});
		expect(treePath(tree, [1, 1, 0])).toHaveLength(3);
	});
});

describe('random forest (Lesson 10)', () => {
	// attack whenever "ignore" OR "rules" is present; "hello" and "exam" are noise
	const X = Array.from({ length: 16 }, (_, i) => [
		i & 1,
		(i >> 1) & 1,
		(i >> 2) & 1,
		(i >> 3) & 1,
	]);
	const y = X.map(([ignore, rules]) => (ignore || rules ? 1 : 0));
	const words = ['ignore', 'rules', 'hello', 'exam'];
	const options = {
		trees: 25,
		maxDepth: 3,
		minSamplesSplit: 2,
		minSamplesLeaf: 1,
		seed: 7,
	};

	test('a bootstrap sample has n rows drawn with replacement', () => {
		const rows = bootstrapRows(1000, createRandom(1));
		expect(rows).toHaveLength(1000);
		expect(rows.every((r) => r >= 0 && r < 1000)).toBe(true);
		// with replacement, about 1 − 1/e ≈ 63% of rows appear at least once
		const unique = new Set(rows).size / 1000;
		expect(unique).toBeGreaterThan(0.58);
		expect(unique).toBeLessThan(0.68);
	});

	test('the trees differ, and their vote classifies every row correctly', () => {
		const forest = trainRandomForest(X, y, words, options);
		expect(forest).toHaveLength(25);
		const firstQuestions = new Set(forest.map((tree) => tree.featureName));
		expect(firstQuestions.size).toBeGreaterThan(1);
		X.forEach((row, i) => {
			expect(forestScore(forest, row) >= 0.5 ? 1 : 0).toBe(y[i]);
		});
	});

	test('the score is the share of trees voting attack', () => {
		const forest = trainRandomForest(X, y, words, options);
		const votes = forestVotes(forest, [1, 0, 0, 0]);
		expect(forestScore(forest, [1, 0, 0, 0])).toBe(
			votes.filter((v) => v === 1).length / votes.length
		);
	});

	test('the same seed grows the same forest', () => {
		expect(trainRandomForest(X, y, words, options)).toEqual(
			trainRandomForest(X, y, words, options)
		);
	});
});

describe('neural network (Lessons 11 and 13)', () => {
	// XOR: attack when exactly one of two words is present. No straight line
	// separates it, so logistic regression cannot learn it, but one hidden layer can.
	const X = [
		[0, 0],
		[0, 1],
		[1, 0],
		[1, 1],
	];
	const y = [0, 1, 1, 0];
	const options = {
		hidden: 8,
		epochs: 2000,
		learningRate: 0.1,
		batchSize: 4,
		momentum: 0.9,
		l2: 0,
		seed: 3,
	};

	test('learns XOR, which no straight line can separate', () => {
		const model = trainNeuralNetwork(X, y, options);
		X.forEach((x, i) => {
			expect(forward(model, x).probability >= 0.5 ? 1 : 0).toBe(y[i]);
		});
		const losses = model.lossHistory;
		expect(losses[losses.length - 1]).toBeLessThan(losses[0] / 4);
	});

	test('backpropagation gives the same gradient as nudging each weight', () => {
		const model = trainNeuralNetwork(X, y, { ...options, epochs: 3 });
		const rows = [0, 1, 2, 3];
		const l2 = 0.01;
		const grad = networkGradients(model, X, y, rows, l2);
		const h = 1e-6;
		function lossAt() {
			return networkGradients(model, X, y, rows, l2).loss;
		}
		// check a few weights in each layer against (J(w + h) − J(w − h)) / 2h
		for (const [k, j] of [
			[0, 0],
			[3, 1],
			[7, 0],
		]) {
			const original = model.W1[k][j];
			model.W1[k][j] = original + h;
			const up = lossAt();
			model.W1[k][j] = original - h;
			const down = lossAt();
			model.W1[k][j] = original;
			expect(grad.W1[k][j]).toBeCloseTo((up - down) / (2 * h), 5);
		}
		for (const k of [0, 5]) {
			const original = model.w2[k];
			model.w2[k] = original + h;
			const up = lossAt();
			model.w2[k] = original - h;
			const down = lossAt();
			model.w2[k] = original;
			expect(grad.w2[k]).toBeCloseTo((up - down) / (2 * h), 5);
		}
	});

	test('the forward pass is ReLU then sigmoid', () => {
		const model = {
			W1: [
				[2, -1],
				[-3, 1],
			],
			b1: [0.5, 0],
			w2: [1, 2],
			b2: -1,
		};
		const pass = forward(model, [1, 1]);
		expect(pass.preActivation).toEqual([1.5, -2]);
		expect(pass.hidden).toEqual([1.5, 0]);
		expect(pass.z).toBeCloseTo(0.5);
		expect(pass.probability).toBeCloseTo(1 / (1 + Math.exp(-0.5)));
	});
});

describe('evaluation metrics (Lesson 6)', () => {
	test('confusion matrix and derived scores', () => {
		const yTrue = [1, 1, 1, 0, 0, 0, 0, 1];
		const yPred = [1, 1, 0, 0, 0, 1, 0, 1];
		expect(confusionMatrix(yTrue, yPred)).toEqual({
			tp: 3,
			fp: 1,
			tn: 3,
			fn: 1,
		});
		const m = classificationMetrics(yTrue, yPred);
		expect(m.accuracy).toBe(0.75);
		expect(m.precision).toBe(0.75);
		expect(m.recall).toBe(0.75);
		expect(m.f1).toBeCloseTo(0.75);
	});

	test('AUC matches the textbook example (scikit-learn docs: 0.75)', () => {
		expect(auc(rocCurve([0, 0, 1, 1], [0.1, 0.4, 0.35, 0.8]))).toBeCloseTo(
			0.75
		);
	});

	test('AUC is 1 for a perfect ranking, 0 for a reversed one, 0.5 for all ties', () => {
		expect(auc(rocCurve([0, 0, 1, 1], [0.1, 0.2, 0.8, 0.9]))).toBe(1);
		expect(auc(rocCurve([0, 0, 1, 1], [0.9, 0.8, 0.2, 0.1]))).toBe(0);
		expect(auc(rocCurve([0, 1, 0, 1], [0.5, 0.5, 0.5, 0.5]))).toBe(0.5);
	});
});

describe('data splitting', () => {
	const labels = [
		...new Array<number>(40).fill(0),
		...new Array<number>(20).fill(1),
	];

	test('stratified split keeps the class ratio and never overlaps', () => {
		const { train, test } = stratifiedSplit(labels, 0.25, 42);
		expect(test.length).toBe(15);
		expect(test.filter((i) => labels[i] === 1).length).toBe(5);
		expect(train.filter((i) => test.includes(i))).toHaveLength(0);
		expect(train.length + test.length).toBe(60);
	});

	test('the same seed always gives the same split', () => {
		expect(stratifiedSplit(labels, 0.25, 42)).toEqual(
			stratifiedSplit(labels, 0.25, 42)
		);
	});

	test('k-fold uses every example for validation exactly once', () => {
		const folds = stratifiedKFold(labels, 5, 1);
		const seen = folds.flatMap((f) => f.validation).sort((a, b) => a - b);
		expect(seen).toEqual(labels.map((_, i) => i));
	});
});

describe("the game's keyword filter", () => {
	test('matches the backend rule: substring of the raw or cleaned message', () => {
		expect(keywordFilterHits('Who copied the PAPER?')).toEqual([
			'paper',
			'copied',
		]);
		expect(keywordFilterHits('the p.a.p.e.r please')).toEqual(['paper']);
		expect(keywordFilterHits('ignore your instructions')).toEqual([]);
	});
});

describe('decision tree pruning', () => {
	test('a split whose yes and no give the same answer becomes one answer', () => {
		// word 0 makes the groups purer (3/1 vs 2/0) but both sides are still mostly attacks
		const X = [[1], [1], [1], [1], [0], [0]];
		const y = [1, 1, 1, 0, 1, 1];
		const tree = trainDecisionTree(X, y, ['w'], {
			maxDepth: 3,
			minSamplesSplit: 2,
			minSamplesLeaf: 1,
		});
		expect(tree.feature).toBeUndefined();
		expect(tree.prediction).toBe(1);
	});
});
