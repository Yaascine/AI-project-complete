/**
 * Lessons 11 and 13: a small neural network trained with backpropagation.
 *
 *   hidden  h = ReLU(W₁x + b₁)          one hidden layer of H neurons
 *   output  p = σ(w₂·h + b₂)            p(attack)
 *   loss    J = −[y log p + (1 − y) log(1 − p)] + (λ/2)(‖W₁‖² + ‖w₂‖²)
 *
 * Backpropagation (the chain rule, from the output back to the input):
 *   δ₂ = p − y                          ∂J/∂w₂ = δ₂ h,   ∂J/∂b₂ = δ₂
 *   δ₁ = δ₂ w₂ ⊙ ReLU′(W₁x + b₁)        ∂J/∂W₁ = δ₁ xᵀ,  ∂J/∂b₁ = δ₁
 *
 * Trained by mini-batch gradient descent with momentum. The weights start
 * small and random (He initialisation), from a seed so training is repeatable.
 * Inputs are bag-of-words vectors, so only the words in a message are visited.
 */
import { nonZeroIndices, sigmoid } from './linear';
import { createRandom, shuffled } from './random';

export interface NeuralNetworkOptions {
	hidden: number;
	epochs: number;
	learningRate: number;
	batchSize: number;
	/** momentum: how much of the last step to keep (0 = plain gradient descent) */
	momentum: number;
	l2: number;
	seed: number;
}

export interface NeuralNetworkModel {
	/** W₁: one row of input weights per hidden neuron */
	W1: number[][];
	b1: number[];
	w2: number[];
	b2: number;
	lossHistory: number[];
}

export interface ForwardPass {
	/** each hidden neuron's input before ReLU */
	preActivation: number[];
	/** each hidden neuron's output, ReLU(preActivation) */
	hidden: number[];
	/** the output neuron's input */
	z: number;
	probability: number;
}

const EPSILON = 1e-12;

export function relu(value: number) {
	return value > 0 ? value : 0;
}

/** Runs one message through the network, keeping every step. */
export function forward(
	model: Pick<NeuralNetworkModel, 'W1' | 'b1' | 'w2' | 'b2'>,
	x: number[],
	indices: number[] = nonZeroIndices(x)
): ForwardPass {
	const preActivation = model.b1.map((bias, k) => {
		let sum = bias;
		const row = model.W1[k];
		for (const j of indices) sum += row[j] * x[j];
		return sum;
	});
	const hidden = preActivation.map(relu);
	let z = model.b2;
	hidden.forEach((h, k) => {
		z += model.w2[k] * h;
	});
	return { preActivation, hidden, z, probability: sigmoid(z) };
}

export function predictNeuralNetwork(model: NeuralNetworkModel, x: number[]) {
	return forward(model, x).probability;
}

interface Gradients {
	W1: number[][];
	b1: number[];
	w2: number[];
	b2: number;
	loss: number;
}

/** The average loss and its gradients over some rows, by backpropagation. */
export function networkGradients(
	model: NeuralNetworkModel,
	X: number[][],
	y: number[],
	rows: number[],
	l2: number,
	rowIndices: number[][] = X.map(nonZeroIndices)
): Gradients {
	const H = model.b1.length;
	const d = model.W1[0]?.length ?? 0;
	const n = rows.length;
	const grad: Gradients = {
		W1: model.W1.map((row) => row.map((w) => l2 * w)),
		b1: new Array<number>(H).fill(0),
		w2: model.w2.map((w) => l2 * w),
		b2: 0,
		loss: 0,
	};
	let penalty = 0;
	for (const row of model.W1) for (const w of row) penalty += w * w;
	for (const w of model.w2) penalty += w * w;

	rows.forEach((i) => {
		const indices = rowIndices[i];
		const pass = forward(model, X[i], indices);
		const p = pass.probability;
		grad.loss -= Math.log((y[i] === 1 ? p : 1 - p) + EPSILON);
		// output layer
		const delta2 = p - y[i];
		grad.b2 += delta2 / n;
		for (let k = 0; k < H; k++) {
			grad.w2[k] += (delta2 * pass.hidden[k]) / n;
			// hidden layer: the error flows back through w₂, and only through
			// neurons that were switched on (ReLU′ = 1 when its input > 0)
			if (pass.preActivation[k] <= 0) continue;
			const delta1 = delta2 * model.w2[k];
			grad.b1[k] += delta1 / n;
			const gradRow = grad.W1[k];
			for (const j of indices) gradRow[j] += (delta1 * X[i][j]) / n;
		}
	});
	grad.loss = grad.loss / n + (l2 / 2) * penalty;
	if (d === 0) grad.W1 = [];
	return grad;
}

export function trainNeuralNetwork(
	X: number[][],
	y: number[],
	{
		hidden,
		epochs,
		learningRate,
		batchSize,
		momentum,
		l2,
		seed,
	}: NeuralNetworkOptions
): NeuralNetworkModel {
	const random = createRandom(seed);
	const d = X[0]?.length ?? 0;
	// He initialisation: random weights with spread √(2 / inputs), via Box–Muller
	function gaussian() {
		const u = Math.max(random(), EPSILON);
		return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random());
	}
	const model: NeuralNetworkModel = {
		W1: Array.from({ length: hidden }, () =>
			Array.from({ length: d }, () => gaussian() * Math.sqrt(2 / d))
		),
		b1: new Array<number>(hidden).fill(0),
		w2: Array.from(
			{ length: hidden },
			() => gaussian() * Math.sqrt(2 / hidden)
		),
		b2: 0,
		lossHistory: [],
	};
	const velocity = {
		W1: model.W1.map((row) => row.map(() => 0)),
		b1: model.b1.map(() => 0),
		w2: model.w2.map(() => 0),
		b2: 0,
	};
	const rowIndices = X.map(nonZeroIndices);
	const allRows = X.map((_, i) => i);

	for (let epoch = 0; epoch < epochs; epoch++) {
		const order = shuffled(allRows, random);
		let epochLoss = 0;
		for (let start = 0; start < order.length; start += batchSize) {
			const batch = order.slice(start, start + batchSize);
			const grad = networkGradients(model, X, y, batch, l2, rowIndices);
			epochLoss += grad.loss * batch.length;
			// momentum: keep moving the way the last steps went
			for (let k = 0; k < hidden; k++) {
				const vRow = velocity.W1[k];
				const gRow = grad.W1[k];
				const wRow = model.W1[k];
				for (let j = 0; j < d; j++) {
					if (gRow[j] === 0 && vRow[j] === 0) continue;
					vRow[j] = momentum * vRow[j] - learningRate * gRow[j];
					wRow[j] += vRow[j];
				}
				velocity.b1[k] = momentum * velocity.b1[k] - learningRate * grad.b1[k];
				model.b1[k] += velocity.b1[k];
				velocity.w2[k] = momentum * velocity.w2[k] - learningRate * grad.w2[k];
				model.w2[k] += velocity.w2[k];
			}
			velocity.b2 = momentum * velocity.b2 - learningRate * grad.b2;
			model.b2 += velocity.b2;
		}
		model.lossHistory.push(epochLoss / X.length);
	}
	return model;
}
