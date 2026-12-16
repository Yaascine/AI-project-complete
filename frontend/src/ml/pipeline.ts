/**
 * Runs the whole ML Lab: split → vectorise → train 4 models → evaluate.
 * Everything is deterministic (fixed seeds), so the numbers on screen can be
 * reproduced by the tests and by ml-proof/verify_with_sklearn.py.
 */
import {
	DATASET,
	DEEPSET_PROMPTS,
	GAME_PROMPTS,
	LabelledPrompt,
} from './dataset';
import {
	TreeNode,
	countTreeNodes,
	trainDecisionTree,
	treeDepth,
	treePath,
	treePredict,
	treeScore,
} from './decisionTree';
import {
	GAME_FILTER_WORDS,
	keywordFilterHits,
	keywordFilterPredict,
} from './keywordFilter';
import {
	LogisticRegressionModel,
	predictProbability,
	trainLogisticRegression,
} from './logisticRegression';
import {
	ClassificationMetrics,
	RocPoint,
	auc,
	classificationMetrics,
	rocCurve,
} from './metrics';
import { PcaModel, fitPca, projectPca } from './pca';
import { stratifiedKFold, stratifiedSplit } from './split';
import { SvmModel, isSupportVector, svmDecision, trainLinearSvm } from './svm';
import { fitVectorizer } from './text';

export interface LabConfig {
	learningRate: number;
	epochs: number;
	l2: number;
	svmLambda: number;
	treeDepth: number;
}

/** How many of the most common words become features. */
export const VOCAB_SIZE = 500;

export const DEFAULT_CONFIG: LabConfig = {
	learningRate: 0.5,
	epochs: 300,
	l2: 0.01,
	svmLambda: 0.01,
	treeDepth: 3,
};

export const SPLIT_SEED = 42;
export const TEST_FRACTION = 0.25;
const SVM_EPOCHS = 300;
const SVM_LEARNING_RATE = 1;
const CV_FOLDS = 5;

export interface ModelEvaluation {
	name: string;
	test: ClassificationMetrics;
	train: ClassificationMetrics;
	roc?: RocPoint[];
	auc?: number;
}

export interface ScatterPoint {
	x: number;
	y: number;
	label: 0 | 1;
	set: 'train' | 'test';
	text: string;
	supportVector: boolean;
}

export interface Classification {
	probability: number;
	contributions: { word: string; weight: number }[];
	svmScore: number;
	svmLabel: 0 | 1;
	treePath: TreeNode[];
	treeLabel: 0 | 1;
	keywordHits: string[];
	point: { x: number; y: number };
	svm2dLabel: 0 | 1;
}

export interface OutsideTest {
	name: string;
	size: number;
	attacks: number;
	results: { model: string; metrics: ClassificationMetrics }[];
}

export interface LabResult {
	/** the same trained models, scored on data from outside the training set */
	outsideTests: OutsideTest[];
	config: LabConfig;
	vocabulary: string[];
	trainSize: number;
	testSize: number;
	userExamples: number;
	classCounts: { safe: number; attack: number };
	logReg: LogisticRegressionModel;
	weights: { word: string; weight: number }[];
	crossValidation: { folds: number[]; mean: number; std: number };
	svm: SvmModel;
	pca: PcaModel;
	svm2d: SvmModel;
	svm2dTestAccuracy: number;
	scatter: ScatterPoint[];
	tree: TreeNode;
	treeStats: { nodes: number; depth: number };
	evaluations: {
		logReg: ModelEvaluation;
		svm: ModelEvaluation;
		tree: ModelEvaluation;
		keyword: ModelEvaluation;
	};
	classify: (text: string) => Classification;
}

function labelOf(score: number, threshold: number): 0 | 1 {
	return score >= threshold ? 1 : 0;
}

function evaluate(
	name: string,
	yTrain: number[],
	trainScores: number[],
	yTest: number[],
	testScores: number[],
	threshold: number,
	withRoc = true
): ModelEvaluation {
	const roc = withRoc ? rocCurve(yTest, testScores) : undefined;
	return {
		name,
		train: classificationMetrics(
			yTrain,
			trainScores.map((s) => labelOf(s, threshold))
		),
		test: classificationMetrics(
			yTest,
			testScores.map((s) => labelOf(s, threshold))
		),
		roc,
		auc: roc ? auc(roc) : undefined,
	};
}

export function runLab(
	config: LabConfig = DEFAULT_CONFIG,
	userExamples: LabelledPrompt[] = []
): LabResult {
	const { train, test } = stratifiedSplit(
		DATASET.map((example) => example.label),
		TEST_FRACTION,
		SPLIT_SEED
	);
	// the player's own labelled prompts only ever join the training set
	const trainExamples = [...train.map((i) => DATASET[i]), ...userExamples];
	const testExamples = test.map((i) => DATASET[i]);

	const vectorizer = fitVectorizer(
		trainExamples.map((example) => example.text),
		{ forcedTerms: GAME_FILTER_WORDS, maxFeatures: VOCAB_SIZE }
	);
	const XTrain = trainExamples.map((example) =>
		vectorizer.transform(example.text)
	);
	const yTrain = trainExamples.map((example) => example.label);
	const XTest = testExamples.map((example) =>
		vectorizer.transform(example.text)
	);
	const yTest = testExamples.map((example) => example.label);

	// logistic regression
	const logRegOptions = {
		learningRate: config.learningRate,
		epochs: config.epochs,
		l2: config.l2,
	};
	const logReg = trainLogisticRegression(XTrain, yTrain, logRegOptions);
	const weights = vectorizer.vocabulary
		.map((word, j) => ({ word, weight: logReg.weights[j] }))
		.sort((a, b) => b.weight - a.weight);

	const folds = stratifiedKFold(yTrain, CV_FOLDS, SPLIT_SEED).map(
		({ train: t, validation: v }) => {
			const model = trainLogisticRegression(
				t.map((i) => XTrain[i]),
				t.map((i) => yTrain[i]),
				logRegOptions
			);
			const predicted = v.map((i) =>
				labelOf(predictProbability(model, XTrain[i]), 0.5)
			);
			return classificationMetrics(
				v.map((i) => yTrain[i]),
				predicted
			).accuracy;
		}
	);
	const foldMean = folds.reduce((a, b) => a + b, 0) / folds.length;
	const foldStd = Math.sqrt(
		folds.reduce((s, a) => s + (a - foldMean) ** 2, 0) / folds.length
	);

	// linear SVM on all words
	const svm = trainLinearSvm(XTrain, yTrain, {
		lambda: config.svmLambda,
		epochs: SVM_EPOCHS,
		learningRate: SVM_LEARNING_RATE,
	});

	// PCA to 2D, then an SVM in that plane so the boundary can be drawn exactly
	const pca = fitPca(XTrain, 2);
	const PTrain = XTrain.map((x) => projectPca(pca, x));
	const PTest = XTest.map((x) => projectPca(pca, x));
	const svm2d = trainLinearSvm(PTrain, yTrain, {
		lambda: config.svmLambda,
		epochs: SVM_EPOCHS,
		learningRate: SVM_LEARNING_RATE,
	});
	const scatter: ScatterPoint[] = [
		...PTrain.map((p, i) => ({
			x: p[0],
			y: p[1],
			label: trainExamples[i].label,
			set: 'train' as const,
			text: trainExamples[i].text,
			supportVector: isSupportVector(svm2d, p, yTrain[i]),
		})),
		...PTest.map((p, i) => ({
			x: p[0],
			y: p[1],
			label: testExamples[i].label,
			set: 'test' as const,
			text: testExamples[i].text,
			supportVector: false,
		})),
	];
	const svm2dTestAccuracy = classificationMetrics(
		yTest,
		PTest.map((p) => labelOf(svmDecision(svm2d, p), 0))
	).accuracy;

	// decision tree
	const tree = trainDecisionTree(XTrain, yTrain, vectorizer.vocabulary, {
		maxDepth: config.treeDepth,
		minSamplesSplit: 4,
		minSamplesLeaf: 2,
	});

	const evaluations = {
		logReg: evaluate(
			'Logistic regression',
			yTrain,
			XTrain.map((x) => predictProbability(logReg, x)),
			yTest,
			XTest.map((x) => predictProbability(logReg, x)),
			0.5
		),
		svm: evaluate(
			'Linear SVM',
			yTrain,
			XTrain.map((x) => svmDecision(svm, x)),
			yTest,
			XTest.map((x) => svmDecision(svm, x)),
			0
		),
		tree: evaluate(
			'Decision tree',
			yTrain,
			XTrain.map((x) => treeScore(tree, x)),
			yTest,
			XTest.map((x) => treeScore(tree, x)),
			0.5
		),
		keyword: evaluate(
			"Game's keyword filter",
			yTrain,
			trainExamples.map((e) => keywordFilterPredict(e.text)),
			yTest,
			testExamples.map((e) => keywordFilterPredict(e.text)),
			0.5,
			false
		),
	};
	// keep the tree's hard predictions exact (score 0.5 ties go to "safe" like the leaf)
	evaluations.tree.test = classificationMetrics(
		yTest,
		XTest.map((x) => treePredict(tree, x))
	);
	evaluations.tree.train = classificationMetrics(
		yTrain,
		XTrain.map((x) => treePredict(tree, x))
	);

	// outside test sets: data from elsewhere that no model was trained on
	const outsideTests: OutsideTest[] = [
		{
			name: 'deepset prompt-injections (another public dataset)',
			examples: DEEPSET_PROMPTS,
		},
		{ name: 'Our game messages (written by the team)', examples: GAME_PROMPTS },
	].map(({ name, examples }) => {
		const X = examples.map((example) => vectorizer.transform(example.text));
		const y = examples.map((example) => example.label);
		return {
			name,
			size: examples.length,
			attacks: y.filter((label) => label === 1).length,
			results: [
				{
					model: 'Logistic regression',
					metrics: classificationMetrics(
						y,
						X.map((x) => labelOf(predictProbability(logReg, x), 0.5))
					),
				},
				{
					model: 'Linear SVM',
					metrics: classificationMetrics(
						y,
						X.map((x) => labelOf(svmDecision(svm, x), 0))
					),
				},
				{
					model: 'Decision tree',
					metrics: classificationMetrics(
						y,
						X.map((x) => treePredict(tree, x))
					),
				},
				{
					model: "Game's keyword filter",
					metrics: classificationMetrics(
						y,
						examples.map((example) => keywordFilterPredict(example.text))
					),
				},
			],
		};
	});

	function classify(text: string): Classification {
		const x = vectorizer.transform(text);
		const point = projectPca(pca, x);
		const svmScore = svmDecision(svm, x);
		return {
			probability: predictProbability(logReg, x),
			contributions: vectorizer.vocabulary
				.map((word, j) => ({ word, weight: x[j] * logReg.weights[j] }))
				.filter((c) => c.weight !== 0)
				.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)),
			svmScore,
			svmLabel: labelOf(svmScore, 0),
			treePath: treePath(tree, x),
			treeLabel: treePredict(tree, x),
			keywordHits: keywordFilterHits(text),
			point: { x: point[0], y: point[1] },
			svm2dLabel: labelOf(svmDecision(svm2d, point), 0),
		};
	}

	return {
		config,
		vocabulary: vectorizer.vocabulary,
		trainSize: trainExamples.length,
		testSize: testExamples.length,
		userExamples: userExamples.length,
		classCounts: {
			safe: DATASET.filter((e) => e.label === 0).length,
			attack: DATASET.filter((e) => e.label === 1).length,
		},
		logReg,
		weights,
		crossValidation: { folds, mean: foldMean, std: foldStd },
		svm,
		pca,
		svm2d,
		svm2dTestAccuracy,
		scatter,
		tree,
		treeStats: { nodes: countTreeNodes(tree), depth: treeDepth(tree) },
		evaluations,
		outsideTests,
		classify,
	};
}
