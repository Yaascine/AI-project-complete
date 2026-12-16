/**
 * Exports the ML Lab's data and results to ml-proof/lab-export.json so that
 * verify_with_sklearn.py can re-run the same experiment in scikit-learn.
 * Run from the repository root:  npm run proof --prefix ml-proof  (see README.md)
 */
import { writeFileSync } from 'fs';
import { join } from 'path';

import { DATASET } from '../frontend/src/ml/dataset';
import { GAME_FILTER_WORDS, keywordFilterPredict } from '../frontend/src/ml/keywordFilter';
import { predictProbability, trainLogisticRegression } from '../frontend/src/ml/logisticRegression';
import { DEFAULT_CONFIG, SPLIT_SEED, TEST_FRACTION, VOCAB_SIZE, runLab } from '../frontend/src/ml/pipeline';
import { stratifiedSplit } from '../frontend/src/ml/split';
import { svmDecision, trainLinearSvm } from '../frontend/src/ml/svm';
import { fitVectorizer } from '../frontend/src/ml/text';

const { train, test } = stratifiedSplit(
	DATASET.map((e) => e.label),
	TEST_FRACTION,
	SPLIT_SEED
);
const trainExamples = train.map((i) => DATASET[i]);
const testExamples = test.map((i) => DATASET[i]);
const vectorizer = fitVectorizer(
	trainExamples.map((e) => e.text),
	{ forcedTerms: GAME_FILTER_WORDS, maxFeatures: VOCAB_SIZE }
);
const XTrain = trainExamples.map((e) => vectorizer.transform(e.text));
const XTest = testExamples.map((e) => vectorizer.transform(e.text));
const yTrain = trainExamples.map((e) => e.label);
const yTest = testExamples.map((e) => e.label);

const lab = runLab(DEFAULT_CONFIG);
const verdicts = testExamples.map((e) => lab.classify(e.text));

// a fully converged logistic regression, to compare weights with scikit-learn
const converged = trainLogisticRegression(XTrain, yTrain, {
	learningRate: 1,
	epochs: 20000,
	l2: DEFAULT_CONFIG.l2,
});

// an SVM trained to convergence: sub-gradient descent only approaches the
// optimum, so the lab's 300-epoch SVM can differ on a few borderline messages
const convergedSvm = trainLinearSvm(XTrain, yTrain, {
	lambda: DEFAULT_CONFIG.svmLambda,
	epochs: 20000,
	learningRate: 1,
});

const leafScore = (path: (typeof verdicts)[number]['treePath']) => {
	const leaf = path[path.length - 1];
	return leaf.counts[1] / leaf.samples;
};

const exported = {
	config: DEFAULT_CONFIG,
	vocabulary: vectorizer.vocabulary,
	XTrain,
	yTrain,
	XTest,
	yTest,
	ours: {
		logRegProbabilities: verdicts.map((v) => v.probability),
		svmScores: verdicts.map((v) => v.svmScore),
		convergedSvmScores: XTest.map((x) => svmDecision(convergedSvm, x)),
		treeLabels: verdicts.map((v) => v.treeLabel),
		treeScores: verdicts.map((v) => leafScore(v.treePath)),
		treeRootWord: lab.tree.featureName,
		keywordLabels: testExamples.map((e) => keywordFilterPredict(e.text)),
		evaluations: lab.evaluations,
		pcaExplainedVarianceRatio: lab.pca.explainedVarianceRatio,
		convergedWeights: converged.weights,
		convergedBias: converged.bias,
		convergedTestProbabilities: XTest.map((x) => predictProbability(converged, x)),
	},
};

const target = join(__dirname, 'lab-export.json');
writeFileSync(target, JSON.stringify(exported));
console.log(`Wrote ${target}`);
