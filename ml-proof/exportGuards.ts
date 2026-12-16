/**
 * Exports the level guards' training data and verdicts to
 * ml-proof/guards-export.json, so verify_guards.py can train scikit-learn's
 * versions of the same four models on exactly the same data.
 *
 * Run from the repository root:  npm run proof  (see README.md)
 */
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

import {
	LOGISTIC_GUARD_OPTIONS,
	SVM_GUARD_OPTIONS,
	guardData,
} from '../frontend/src/ml/guard';
import { GUARD_FILES } from '../frontend/src/ml/guardFiles';
import { GuardFile, runGuard } from '../frontend/src/ml/guardModel';
import {
	predictProbability,
	trainLogisticRegression,
} from '../frontend/src/ml/logisticRegression';
import { VOCAB_SIZE } from '../frontend/src/ml/pipeline';
import { svmDecision, trainLinearSvm } from '../frontend/src/ml/svm';
import { fitVectorizer } from '../frontend/src/ml/text';

const GUARD_DIR = join(__dirname, '../guard-models');
const { train, publicTest, gameTest } = guardData();
const vectorizer = fitVectorizer(
	train.map((example) => example.text),
	{ maxFeatures: VOCAB_SIZE }
);

/** Each message as the positions of the words it contains (a sparse 0/1 row). */
function rows(texts: string[]) {
	return texts.map((text) =>
		vectorizer.transform(text).flatMap((value, j) => (value === 1 ? [j] : []))
	);
}

const guards = [1, 2, 3, 4].map((level) => {
	const guard = JSON.parse(
		readFileSync(join(GUARD_DIR, GUARD_FILES[level - 1]), 'utf8')
	) as GuardFile;
	if (guard.vocabulary.join('|') !== vectorizer.vocabulary.join('|')) {
		throw new Error(
			`${GUARD_FILES[level - 1]} was trained on a different vocabulary`
		);
	}
	function verdicts(texts: string[]) {
		return texts.map((text) => {
			const verdict = runGuard(guard, text);
			// the number each guard compares with its threshold
			return verdict.votes
				? verdict.score
				: (verdict.probability ?? verdict.score);
		});
	}
	const { kind, name, threshold } = guard;
	return {
		level,
		kind,
		name,
		threshold,
		options: 'options' in guard ? guard.options : null,
		evaluations: guard.evaluations.map((evaluation) => ({
			name: evaluation.name,
			metrics: evaluation.metrics,
		})),
		// the neural network's weights, to load into scikit-learn's MLPClassifier
		network:
			guard.kind === 'neural_network'
				? { W1: guard.W1, b1: guard.b1, w2: guard.w2, b2: guard.b2 }
				: null,
		ours: {
			publicTest: verdicts(publicTest.map((example) => example.text)),
			gameTest: verdicts(gameTest.map((example) => example.text)),
		},
	};
});

// Logistic regression and the SVM each have one best answer. The guards stop
// training early, so our code is also trained to the end here, to compare
// with scikit-learn weight by weight.
const XTrain = train.map((example) => vectorizer.transform(example.text));
const yTrain = train.map((example) => example.label);
const XTests = [...publicTest, ...gameTest].map((example) =>
	vectorizer.transform(example.text)
);
const convergedLogistic = trainLogisticRegression(XTrain, yTrain, {
	...LOGISTIC_GUARD_OPTIONS,
	learningRate: 1,
	epochs: 20000,
});
// sub-gradient steps shrink as η/√t, so a bigger η is needed to get all the way
const convergedSvm = trainLinearSvm(XTrain, yTrain, {
	...SVM_GUARD_OPTIONS,
	learningRate: 20,
	epochs: 20000,
});

const exported = {
	converged: {
		logistic: {
			weights: convergedLogistic.weights,
			bias: convergedLogistic.bias,
			// public test then game test
			testProbabilities: XTests.map((x) =>
				predictProbability(convergedLogistic, x)
			),
		},
		svm: {
			weights: convergedSvm.weights,
			bias: convergedSvm.bias,
			testScores: XTests.map((x) => svmDecision(convergedSvm, x)),
		},
	},
	vocabularySize: vectorizer.vocabulary.length,
	train: {
		rows: rows(train.map((example) => example.text)),
		labels: train.map((example) => example.label),
	},
	publicTest: {
		rows: rows(publicTest.map((example) => example.text)),
		labels: publicTest.map((example) => example.label),
	},
	gameTest: {
		rows: rows(gameTest.map((example) => example.text)),
		labels: gameTest.map((example) => example.label),
	},
	guards,
};

const target = join(__dirname, 'guards-export.json');
writeFileSync(target, JSON.stringify(exported));
console.log(`Wrote ${target}`);
