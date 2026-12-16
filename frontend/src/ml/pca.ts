/**
 * Lesson 12 (dimensionality reduction): principal component analysis.
 * Centre the data, build the covariance matrix C = XᵀX / (n − 1), then find its
 * top eigenvectors by power iteration with deflation.
 */
import { dot, nonZeroIndices } from './linear';
import { createRandom } from './random';

export interface PcaModel {
	mean: number[];
	components: number[][];
	explainedVariance: number[];
	explainedVarianceRatio: number[];
}

export function fitPca(
	X: number[][],
	nComponents: number,
	iterations = 500
): PcaModel {
	const n = X.length;
	const d = X[0].length;
	const mean = new Array<number>(d).fill(0);
	X.forEach((row) => {
		row.forEach((value, j) => (mean[j] += value / n));
	});
	// covariance = (Σ x xᵀ − n · mean meanᵀ) / (n − 1), summed over each row's
	// non-zero entries only (bag-of-words rows are mostly zeros)
	const covariance = Array.from({ length: d }, () =>
		new Array<number>(d).fill(0)
	);
	X.forEach((row) => {
		const indices = nonZeroIndices(row);
		for (const a of indices) {
			for (const b of indices) covariance[a][b] += row[a] * row[b];
		}
	});
	for (let a = 0; a < d; a++) {
		for (let b = 0; b < d; b++) {
			covariance[a][b] = (covariance[a][b] - n * mean[a] * mean[b]) / (n - 1);
		}
	}
	const totalVariance = covariance.reduce((sum, row, i) => sum + row[i], 0);

	const random = createRandom(7);
	const components: number[][] = [];
	const explainedVariance: number[] = [];
	for (let c = 0; c < nComponents; c++) {
		let vector = Array.from({ length: d }, () => random() - 0.5);
		let eigenvalue = 0;
		for (let it = 0; it < iterations; it++) {
			const next = covariance.map((row) => dot(row, vector));
			const norm = Math.sqrt(dot(next, next)) || 1;
			const updated = next.map((value) => value / norm);
			// stop once the direction no longer changes
			const change = updated.reduce(
				(sum, value, j) => sum + Math.abs(value - vector[j]),
				0
			);
			vector = updated;
			eigenvalue = norm;
			if (change < 1e-10) break;
		}
		// fix the sign so results are stable: largest entry positive
		const largest = vector.reduce(
			(m, v) => (Math.abs(v) > Math.abs(m) ? v : m),
			0
		);
		if (largest < 0) vector = vector.map((value) => -value);
		components.push(vector);
		explainedVariance.push(eigenvalue);
		// deflate: C ← C − λ v vᵀ
		for (let a = 0; a < d; a++) {
			for (let b = 0; b < d; b++)
				covariance[a][b] -= eigenvalue * vector[a] * vector[b];
		}
	}
	return {
		mean,
		components,
		explainedVariance,
		explainedVarianceRatio: explainedVariance.map((v) => v / totalVariance),
	};
}

export function projectPca(model: PcaModel, x: number[]) {
	const centred = x.map((value, j) => value - model.mean[j]);
	return model.components.map((component) => dot(component, centred));
}
