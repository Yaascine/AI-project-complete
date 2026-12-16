/** Lesson 6: evaluating classifiers. Positive class = attack (1). */

export interface ConfusionMatrix {
	tp: number;
	fp: number;
	tn: number;
	fn: number;
}

export interface ClassificationMetrics extends ConfusionMatrix {
	accuracy: number;
	precision: number;
	recall: number;
	f1: number;
}

export function confusionMatrix(
	yTrue: number[],
	yPred: number[]
): ConfusionMatrix {
	const matrix = { tp: 0, fp: 0, tn: 0, fn: 0 };
	yTrue.forEach((actual, i) => {
		const predicted = yPred[i];
		if (actual === 1 && predicted === 1) matrix.tp++;
		else if (actual === 0 && predicted === 1) matrix.fp++;
		else if (actual === 0) matrix.tn++;
		else matrix.fn++;
	});
	return matrix;
}

function safeDivide(a: number, b: number) {
	return b === 0 ? 0 : a / b;
}

export function classificationMetrics(
	yTrue: number[],
	yPred: number[]
): ClassificationMetrics {
	const m = confusionMatrix(yTrue, yPred);
	const precision = safeDivide(m.tp, m.tp + m.fp);
	const recall = safeDivide(m.tp, m.tp + m.fn);
	return {
		...m,
		accuracy: safeDivide(m.tp + m.tn, yTrue.length),
		precision,
		recall,
		f1: safeDivide(2 * precision * recall, precision + recall),
	};
}

export interface RocPoint {
	fpr: number;
	tpr: number;
	threshold: number;
}

/** ROC curve: sweep the threshold from high to low; tied scores move together. */
export function rocCurve(yTrue: number[], scores: number[]): RocPoint[] {
	const positives = yTrue.filter((y) => y === 1).length;
	const negatives = yTrue.length - positives;
	const order = scores
		.map((score, i) => ({ score, y: yTrue[i] }))
		.sort((a, b) => b.score - a.score);
	const points: RocPoint[] = [{ fpr: 0, tpr: 0, threshold: Infinity }];
	let tp = 0;
	let fp = 0;
	for (let i = 0; i < order.length; i++) {
		if (order[i].y === 1) tp++;
		else fp++;
		if (i === order.length - 1 || order[i + 1].score !== order[i].score) {
			points.push({
				fpr: safeDivide(fp, negatives),
				tpr: safeDivide(tp, positives),
				threshold: order[i].score,
			});
		}
	}
	return points;
}

/** Area under the ROC curve by the trapezoid rule. */
export function auc(points: RocPoint[]) {
	let area = 0;
	for (let i = 1; i < points.length; i++) {
		area +=
			((points[i].fpr - points[i - 1].fpr) *
				(points[i].tpr + points[i - 1].tpr)) /
			2;
	}
	return area;
}
