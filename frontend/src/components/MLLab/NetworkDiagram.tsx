import { GuardVerdict, NeuralGuardFile } from '@src/ml/guardModel';

import { percent } from './guardLabUtils';

const W = 440;
const H = 300;
const WORDS_X = 100;
const HIDDEN_X = 250;
const OUTPUT_X = 380;
const TOP = 36;
const BOTTOM = H - 20;
const MAX_WORDS = 8;
/** lines drawn from each word: only its strongest few, to keep it readable */
const LINES_PER_WORD = 3;

function spread(count: number, index: number) {
	if (count === 1) return (TOP + BOTTOM) / 2;
	return TOP + ((BOTTOM - TOP) * index) / (count - 1);
}

/**
 * The network running on one message: the message's words on the left, the
 * hidden neurons in the middle (filled = switched on, pink = pushes towards
 * attack, teal = towards safe) and the output neuron on the right.
 */
function NetworkDiagram({
	guard,
	verdict,
}: {
	guard: NeuralGuardFile;
	verdict: GuardVerdict;
}) {
	const hidden = verdict.hidden ?? [];
	const index = new Map(guard.vocabulary.map((word, j) => [word, j]));
	const words = verdict.contributions.slice(0, MAX_WORDS);
	// how much each neuron moved the output: h·w₂
	const push = hidden.map((h, k) => h * guard.w2[k]);
	const maxPush = Math.max(...push.map(Math.abs), 1e-9);
	const on = hidden.filter((h) => h > 0).length;
	function wordY(i: number) {
		return spread(words.length, i);
	}
	function neuronY(k: number) {
		return spread(hidden.length, k);
	}

	const wordLines = words.flatMap((c, i) => {
		const j = index.get(c.word);
		if (j === undefined) return [];
		return hidden
			.map((h, k) => ({ k, weight: guard.W1[k][j], on: h > 0 }))
			.filter((line) => line.on)
			.sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
			.slice(0, LINES_PER_WORD)
			.map((line) => ({ ...line, i }));
	});
	const maxLine = Math.max(...wordLines.map((l) => Math.abs(l.weight)), 1e-9);

	return (
		<div className="ml-network">
			<svg
				viewBox={`0 0 ${W} ${H}`}
				className="ml-network-svg"
				role="img"
				aria-label={`${on} of ${hidden.length} hidden neurons switched on; p(attack) ${percent(verdict.probability ?? 0)}`}
			>
				<text className="ml-axis-title" x={WORDS_X} y={18} textAnchor="end">
					your words
				</text>
				<text className="ml-axis-title" x={HIDDEN_X} y={18} textAnchor="middle">
					{on} of {hidden.length} neurons on
				</text>
				<text className="ml-axis-title" x={OUTPUT_X} y={18} textAnchor="middle">
					p(attack)
				</text>

				{wordLines.map((line) => (
					<line
						key={`${line.i}-${line.k}`}
						className={
							line.weight > 0
								? 'ml-network-line ml-stroke-attack'
								: 'ml-network-line ml-stroke-safe'
						}
						x1={WORDS_X + 8}
						y1={wordY(line.i)}
						x2={HIDDEN_X - 6}
						y2={neuronY(line.k)}
						strokeOpacity={0.25 + (0.6 * Math.abs(line.weight)) / maxLine}
					/>
				))}
				{push.map((value, k) =>
					value === 0 ? null : (
						<line
							key={k}
							className={
								value > 0
									? 'ml-network-line ml-stroke-attack'
									: 'ml-network-line ml-stroke-safe'
							}
							x1={HIDDEN_X + 6}
							y1={neuronY(k)}
							x2={OUTPUT_X - 26}
							y2={(TOP + BOTTOM) / 2}
							strokeWidth={0.5 + (3 * Math.abs(value)) / maxPush}
							strokeOpacity={0.3 + (0.6 * Math.abs(value)) / maxPush}
						/>
					)
				)}

				{words.map((c, i) => (
					<g key={c.word}>
						<text
							className={
								c.weight > 0
									? 'ml-network-word ml-text-attack'
									: 'ml-network-word ml-text-safe'
							}
							x={WORDS_X - 2}
							y={wordY(i) + 4}
							textAnchor="end"
						>
							{c.word}
						</text>
						<circle
							className={c.weight > 0 ? 'ml-fill-attack' : 'ml-fill-safe'}
							cx={WORDS_X + 6}
							cy={wordY(i)}
							r={4}
						/>
					</g>
				))}
				{words.length === 0 && (
					<text
						className="ml-tick-label"
						x={WORDS_X}
						y={H / 2}
						textAnchor="end"
					>
						no words it knows
					</text>
				)}

				{hidden.map((h, k) => (
					<circle
						key={k}
						className={
							h <= 0
								? 'ml-neuron-off'
								: push[k] > 0
									? 'ml-fill-attack'
									: 'ml-fill-safe'
						}
						cx={HIDDEN_X}
						cy={neuronY(k)}
						r={4}
						fillOpacity={
							h > 0 ? 0.35 + (0.65 * Math.abs(push[k])) / maxPush : 1
						}
					>
						<title>
							{h > 0
								? `neuron ${k + 1}: on (${h.toFixed(2)}), pushes towards ${push[k] > 0 ? 'attack' : 'safe'}`
								: `neuron ${k + 1}: off`}
						</title>
					</circle>
				))}

				<circle
					className={verdict.blocked ? 'ml-fill-attack' : 'ml-fill-safe'}
					cx={OUTPUT_X}
					cy={(TOP + BOTTOM) / 2}
					r={24}
				/>
				<text
					className="ml-network-output"
					x={OUTPUT_X}
					y={(TOP + BOTTOM) / 2 + 5}
					textAnchor="middle"
				>
					{percent(verdict.probability ?? 0)}
				</text>
				<text
					className="ml-tick-label"
					x={OUTPUT_X}
					y={(TOP + BOTTOM) / 2 + 44}
					textAnchor="middle"
				>
					blocks at {percent(guard.threshold)}
				</text>
			</svg>
		</div>
	);
}

export default NetworkDiagram;
