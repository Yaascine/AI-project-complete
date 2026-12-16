/**
 * Lessons 3–5 & 9: logistic regression trained with batch gradient descent.
 *
 *   p(attack | x) = σ(w·x + b)
 *   J(w, b) = −(1/n) Σ [ y log p + (1 − y) log(1 − p) ] + (λ/2)‖w‖²
 *   ∂J/∂w   = (1/n) Σ (p − y) x + λw          ∂J/∂b = (1/n) Σ (p − y)
 *
 * The bias b is not regularised (same convention as scikit-learn).
 */
import { dot, nonZeroIndices, sigmoid, sparseDot } from './linear';

export interface LogisticRegressionOptions {
	learningRate: number;
	epochs: number;
	l2: number;
}

export interface LogisticRegressionModel {
	weights: number[];
	bias: number;
	lossHistory: number[];
}

const EPSILON = 1e-12;

export function logisticLoss(
	X: number[][],
	y: number[],
	weights: number[],
	bias: number,
	l2: number
) {
	let loss = 0;
	X.forEach((row, i) => {
		const p = sigmoid(sparseDot(weights, row) + bias);
		loss -=
			y[i] * Math.log(p + EPSILON) + (1 - y[i]) * Math.log(1 - p + EPSILON);
	});
	return loss / X.length + (l2 / 2) * dot(weights, weights);
}

export function logisticGradient(
	X: number[][],
	y: number[],
	weights: number[],
	bias: number,
	l2: number,
	rowIndices: number[][] = X.map(nonZeroIndices)
) {
	const gradWeights = weights.map((w) => l2 * w);
	let gradBias = 0;
	let loss = 0;
	const n = X.length;
	X.forEach((row, i) => {
		const indices = rowIndices[i];
		let z = bias;
		for (const j of indices) z += weights[j] * row[j];
		const p = sigmoid(z);
		// cross-entropy: only the term for the true label is non-zero
		loss -= Math.log((y[i] === 1 ? p : 1 - p) + EPSILON);
		const error = p - y[i];
		for (const j of indices) {
			gradWeights[j] += (error * row[j]) / n;
		}
		gradBias += error / n;
	});
	// the loss at these weights, computed in the same pass as the gradient
	loss = loss / n + (l2 / 2) * dot(weights, weights);
	return { gradWeights, gradBias, loss };
}

export function trainLogisticRegression(
	X: number[][],
	y: number[],
	{ learningRate, epochs, l2 }: LogisticRegressionOptions
): LogisticRegressionModel {
	const weights = new Array<number>(X[0]?.length ?? 0).fill(0);
	let bias = 0;
	const lossHistory: number[] = [];
	const rowIndices = X.map(nonZeroIndices);
	for (let epoch = 0; epoch < epochs; epoch++) {
		const { gradWeights, gradBias, loss } = logisticGradient(
			X,
			y,
			weights,
			bias,
			l2,
			rowIndices
		);
		lossHistory.push(loss);
		for (let j = 0; j < weights.length; j++) {
			weights[j] -= learningRate * gradWeights[j];
		}
		bias -= learningRate * gradBias;
	}
	lossHistory.push(logisticLoss(X, y, weights, bias, l2));
	return { weights, bias, lossHistory };
}

export function predictProbability(
	model: LogisticRegressionModel,
	x: number[]
) {
	return sigmoid(dot(model.weights, x) + model.bias);
}
