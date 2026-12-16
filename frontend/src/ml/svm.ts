/**
 * Lesson 7: linear support vector machine (soft margin), primal form.
 *
 *   minimise  (λ/2)‖w‖² + (1/n) Σ max(0, 1 − yᵢ(w·xᵢ + b))     with yᵢ ∈ {−1, +1}
 *
 * Trained by full-batch sub-gradient descent with step size η/√t.
 * Points with yᵢ(w·xᵢ + b) ≤ 1 lie on or inside the margin: the support vectors.
 */
import { dot, nonZeroIndices, sparseDot } from './linear';

export interface SvmOptions {
	lambda: number;
	epochs: number;
	learningRate: number;
}

export interface SvmModel {
	weights: number[];
	bias: number;
	objectiveHistory: number[];
}

function toSign(label: number) {
	return label === 1 ? 1 : -1;
}

export function svmObjective(
	X: number[][],
	y: number[],
	weights: number[],
	bias: number,
	lambda: number
) {
	let hinge = 0;
	X.forEach((row, i) => {
		hinge += Math.max(0, 1 - toSign(y[i]) * (sparseDot(weights, row) + bias));
	});
	return (lambda / 2) * dot(weights, weights) + hinge / X.length;
}

export function trainLinearSvm(
	X: number[][],
	y: number[],
	{ lambda, epochs, learningRate }: SvmOptions
): SvmModel {
	const d = X[0]?.length ?? 0;
	let weights = new Array<number>(d).fill(0);
	let bias = 0;
	const n = X.length;
	const objectiveHistory: number[] = [];
	// keep the best iterate: sub-gradient steps do not always go downhill
	let best = { weights: [...weights], bias, objective: Infinity };
	function track(objective: number) {
		objectiveHistory.push(objective);
		if (objective < best.objective)
			best = { weights: [...weights], bias, objective };
	}

	const rowIndices = X.map(nonZeroIndices);
	for (let t = 1; t <= epochs; t++) {
		// one pass gives both the objective at these weights and the sub-gradient
		const gradWeights = weights.map((w) => lambda * w);
		let gradBias = 0;
		let hinge = 0;
		X.forEach((row, i) => {
			const sign = toSign(y[i]);
			const indices = rowIndices[i];
			let z = bias;
			for (const j of indices) z += weights[j] * row[j];
			const margin = sign * z;
			if (margin < 1) {
				hinge += 1 - margin;
				for (const j of indices) gradWeights[j] -= (sign * row[j]) / n;
				gradBias -= sign / n;
			}
		});
		track((lambda / 2) * dot(weights, weights) + hinge / n);
		const step = learningRate / Math.sqrt(t);
		weights = weights.map((w, j) => w - step * gradWeights[j]);
		bias -= step * gradBias;
	}
	track(svmObjective(X, y, weights, bias, lambda));
	return { weights: best.weights, bias: best.bias, objectiveHistory };
}

export function svmDecision(model: SvmModel, x: number[]) {
	return dot(model.weights, x) + model.bias;
}

export function isSupportVector(model: SvmModel, x: number[], label: number) {
	return toSign(label) * svmDecision(model, x) <= 1 + 1e-9;
}
