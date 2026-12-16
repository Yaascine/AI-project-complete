export function dot(a: readonly number[], b: readonly number[]) {
	let sum = 0;
	for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
	return sum;
}

export function sigmoid(z: number) {
	if (z >= 0) return 1 / (1 + Math.exp(-z));
	const e = Math.exp(z);
	return e / (1 + e);
}

// Bag-of-words rows are almost all zeros. Remember where each row's non-zero
// entries are, so the training loops skip the zeros (same result, much faster).
const nonZeroCache = new WeakMap<readonly number[], number[]>();

export function nonZeroIndices(row: readonly number[]): number[] {
	let indices = nonZeroCache.get(row);
	if (!indices) {
		indices = [];
		for (let j = 0; j < row.length; j++) if (row[j] !== 0) indices.push(j);
		nonZeroCache.set(row, indices);
	}
	return indices;
}

/** dot(weights, row) using only the row's non-zero entries. */
export function sparseDot(weights: readonly number[], row: readonly number[]) {
	let sum = 0;
	for (const j of nonZeroIndices(row)) sum += weights[j] * row[j];
	return sum;
}
