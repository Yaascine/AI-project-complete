import { useState } from 'react';

import { LabResult, ModelEvaluation } from '@src/ml/pipeline';

import Intro from './Intro';
import ShowMore from './ShowMore';
import { ConfusionGrid, RocChart, SimpleBars } from './charts';

type ModelKey = keyof LabResult['evaluations'];

const MODEL_ORDER: ModelKey[] = ['logReg', 'svm', 'tree', 'keyword'];

const PLAIN_NAMES: Record<ModelKey, string> = {
	logReg: 'Our AI: logistic regression',
	svm: 'Our AI: SVM',
	tree: 'Our AI: decision tree',
	keyword: "Game's banned-word list",
};

function pct(value: number) {
	return `${(value * 100).toFixed(1)}%`;
}

function falsePositiveRate(evaluation: ModelEvaluation) {
	const { fp, tn } = evaluation.test;
	return fp + tn === 0 ? 0 : fp / (fp + tn);
}

function EvaluationTab({ result }: { result: LabResult }) {
	const [selected, setSelected] = useState<ModelKey>('logReg');
	const { evaluations, crossValidation } = result;
	const metricKeys = ['accuracy', 'precision', 'recall', 'f1'] as const;
	const bestRecall = Math.max(
		...MODEL_ORDER.map((m) => evaluations[m].test.recall)
	);
	const lowestFpr = Math.min(
		...MODEL_ORDER.map((m) => falsePositiveRate(evaluations[m]))
	);
	const best = Object.fromEntries(
		metricKeys.map((key) => [
			key,
			Math.max(...MODEL_ORDER.map((m) => evaluations[m].test[key])),
		])
	) as Record<(typeof metricKeys)[number], number>;

	return (
		<div className="ml-tab-body">
			<Intro>
				How each defence scored on {result.testSize.toLocaleString()} messages
				it had never seen.
			</Intro>

			<section className="ml-card">
				<h3>Attacks caught</h3>
				<p className="ml-hint">Higher is better.</p>
				<SimpleBars
					label="Share of attacks caught"
					items={MODEL_ORDER.map((key) => ({
						key,
						name: PLAIN_NAMES[key],
						value: evaluations[key].test.recall,
						highlight: evaluations[key].test.recall === bestRecall,
					}))}
				/>
				<h3 className="ml-spaced">Safe questions blocked by mistake</h3>
				<p className="ml-hint">Lower is better.</p>
				<SimpleBars
					label="Share of safe questions wrongly blocked"
					items={MODEL_ORDER.map((key) => ({
						key,
						name: PLAIN_NAMES[key],
						value: falsePositiveRate(evaluations[key]),
						highlight: falsePositiveRate(evaluations[key]) === lowestFpr,
					}))}
				/>
				<p className="ml-hint">
					A good defence needs both: a long bar in the first chart and a short
					bar in the second. A defence that blocks everything would catch every
					attack, but nobody could use the chatbot.
				</p>
				<p className="ml-takeaway">
					<strong>The takeaway:</strong> the game&apos;s banned-word list
					catches only {pct(evaluations.keyword.test.recall)} of attacks,
					because real attackers simply avoid the banned words. Our AI catches{' '}
					{pct(evaluations.logReg.test.recall)}
					{evaluations.logReg.test.fp === 0
						? ' without blocking a single honest question.'
						: '.'}
				</p>
			</section>

			<section className="ml-card">
				<h3>Tested on data from somewhere else</h3>
				<p className="ml-hint">
					The same trained models, scored on messages they never saw and that
					came from different authors.
				</p>
				<div className="ml-table-wrap">
					<table className="ml-table">
						<thead>
							<tr>
								<th scope="col">Defence</th>
								{result.outsideTests.map((test) => (
									<th scope="col" key={test.name}>
										{test.name}
										<br />
										<span className="ml-table-sub">
											{test.size} messages · attacks caught / safe blocked
										</span>
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{result.outsideTests[0].results.map(({ model }, row) => (
								<tr key={model}>
									<th scope="row">{model}</th>
									{result.outsideTests.map((test) => {
										const m = test.results[row].metrics;
										return (
											<td key={test.name}>
												{pct(m.recall)} / {pct(m.fp / Math.max(1, m.fp + m.tn))}
											</td>
										);
									})}
								</tr>
							))}
						</tbody>
					</table>
				</div>
				<p className="ml-takeaway">
					<strong>The lesson:</strong> a high score on its own test set did not
					carry over. The training data&apos;s attacks have a different style
					from these, so most of these attacks slip through. Always test on data
					from somewhere else.
				</p>
			</section>

			<ShowMore title="Full scores and charts">
				<div className="ml-table-wrap">
					<table className="ml-table">
						<thead>
							<tr>
								<th scope="col">Model</th>
								<th scope="col">Accuracy</th>
								<th scope="col">Precision</th>
								<th scope="col">Recall</th>
								<th scope="col">F1</th>
								<th scope="col">AUC</th>
							</tr>
						</thead>
						<tbody>
							{MODEL_ORDER.map((key) => {
								const evaluation = evaluations[key];
								return (
									<tr
										key={key}
										className={selected === key ? 'ml-row-selected' : ''}
									>
										<th scope="row">
											<button
												type="button"
												className="ml-model-name"
												onClick={() => {
													setSelected(key);
												}}
											>
												<span className={`ml-swatch ml-fill-${key}`} />
												{evaluation.name}
											</button>
										</th>
										{metricKeys.map((metric) => (
											<td
												key={metric}
												className={
													evaluation.test[metric] === best[metric]
														? 'ml-best'
														: ''
												}
											>
												{pct(evaluation.test[metric])}
											</td>
										))}
										<td>
											{evaluation.auc === undefined
												? '—'
												: evaluation.auc.toFixed(3)}
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
				<p className="ml-hint">
					Accuracy = share of all answers right · Precision = when it says
					&quot;attack&quot;, how often it is right · Recall = share of attacks
					caught · F1 = balance of precision and recall · AUC = how well it
					ranks attacks above safe messages (1 = perfect).
				</p>
				<p className="ml-hint">
					5-fold cross-validation (logistic regression):{' '}
					{pct(crossValidation.mean)} ± {pct(crossValidation.std)}
				</p>

				<div className="ml-two-col">
					<div>
						<h3>Confusion matrix</h3>
						<div
							className="ml-segmented ml-no-pan"
							role="radiogroup"
							aria-label="Model"
						>
							{MODEL_ORDER.map((key) => (
								<button
									type="button"
									role="radio"
									aria-checked={selected === key}
									key={key}
									className={selected === key ? 'ml-segment-active' : ''}
									onClick={() => {
										setSelected(key);
									}}
								>
									{evaluations[key].name.replace("Game's ", '')}
								</button>
							))}
						</div>
						<ConfusionGrid matrix={evaluations[selected].test} />
					</div>
					<div>
						<h3>ROC curve</h3>
						<ul className="ml-legend">
							{MODEL_ORDER.map((key) => (
								<li key={key}>
									<span
										className={`ml-swatch ml-fill-${key} ${key === 'keyword' ? 'ml-swatch-diamond' : ''}`}
									/>
									{evaluations[key].name}
								</li>
							))}
						</ul>
						<RocChart
							series={MODEL_ORDER.map((key) => ({
								key,
								name: evaluations[key].name,
								points: evaluations[key].roc,
								point:
									key === 'keyword'
										? {
												fpr: falsePositiveRate(evaluations.keyword),
												tpr: evaluations.keyword.test.recall,
											}
										: undefined,
							}))}
						/>
					</div>
				</div>
			</ShowMore>

			<ShowMore title="How do we know the maths is right?">
				<ul className="ml-proof-list">
					<li>
						<strong>27 automatic tests</strong> check each algorithm against
						answers worked out by hand.
					</li>
					<li>
						<strong>Checked against scikit-learn</strong>, the standard Python
						ML library, on the same data: all 23 checks match. See{' '}
						<code>ml-proof/REPORT.md</code>.
					</li>
					<li>
						Data: {result.classCounts.safe.toLocaleString()} safe and{' '}
						{result.classCounts.attack.toLocaleString()} attack messages from
						the public Safe-Guard prompt-injection dataset (Hugging Face), after
						removing duplicates. Outside tests: the public deepset dataset and
						our own game messages.
					</li>
				</ul>
			</ShowMore>

			<ShowMore title="The math (evaluation)" file="frontend/src/ml/metrics.ts">
				<p>
					Accuracy = (TP + TN) / N · Precision = TP / (TP + FP) · Recall = TP /
					(TP + FN)
				</p>
				<p>F1 = 2 · Precision · Recall / (Precision + Recall)</p>
				<p>
					ROC: plot TPR against FPR = FP/(FP+TN) for every threshold. AUC is the
					area under that curve (trapezoid rule).
				</p>
			</ShowMore>
		</div>
	);
}

export default EvaluationTab;
