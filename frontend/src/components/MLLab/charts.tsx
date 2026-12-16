import { PointerEvent, useState } from 'react';

import { ConfusionMatrix, RocPoint } from '@src/ml/metrics';

function svgPoint(
	event: PointerEvent<SVGSVGElement>,
	width: number,
	height: number
) {
	const rect = event.currentTarget.getBoundingClientRect();
	return {
		x: ((event.clientX - rect.left) / rect.width) * width,
		y: ((event.clientY - rect.top) / rect.height) * height,
	};
}

function niceTicks(max: number, count: number) {
	return Array.from({ length: count + 1 }, (_, i) => (max * i) / count);
}

/* ---------- training loss curve ---------- */

export function LossChart({
	values,
	label,
}: {
	values: number[];
	label: string;
}) {
	const width = 520;
	const height = 200;
	const margin = { top: 12, right: 16, bottom: 40, left: 44 };
	const plotW = width - margin.left - margin.right;
	const plotH = height - margin.top - margin.bottom;
	const maxY = Math.max(...values, 0.01) * 1.05;
	const lastIndex = Math.max(values.length - 1, 1);
	function xOf(i: number) {
		return margin.left + (i / lastIndex) * plotW;
	}
	function yOf(v: number) {
		return margin.top + plotH - (v / maxY) * plotH;
	}
	const [hover, setHover] = useState<number | null>(null);

	const path = values
		.map((v, i) => `${i ? 'L' : 'M'}${xOf(i)},${yOf(v)}`)
		.join(' ');
	const hovered = hover === null ? null : values[hover];

	return (
		<svg
			className="ml-chart"
			viewBox={`0 0 ${width} ${height}`}
			role="img"
			aria-label={`${label}: from ${values[0].toFixed(3)} to ${values[values.length - 1].toFixed(3)}`}
			onPointerMove={(event) => {
				const { x } = svgPoint(event, width, height);
				const i = Math.round(((x - margin.left) / plotW) * lastIndex);
				setHover(Math.min(values.length - 1, Math.max(0, i)));
			}}
			onPointerLeave={() => {
				setHover(null);
			}}
		>
			{niceTicks(maxY, 3).map((tick) => (
				<g key={tick}>
					<line
						className="ml-grid"
						x1={margin.left}
						x2={width - margin.right}
						y1={yOf(tick)}
						y2={yOf(tick)}
					/>
					<text
						className="ml-axis-text"
						x={margin.left - 6}
						y={yOf(tick) + 4}
						textAnchor="end"
					>
						{tick.toFixed(2)}
					</text>
				</g>
			))}
			{niceTicks(lastIndex, 4).map((tick) => (
				<text
					key={tick}
					className="ml-axis-text"
					x={xOf(tick)}
					y={height - 22}
					textAnchor="middle"
				>
					{Math.round(tick)}
				</text>
			))}
			<text
				className="ml-axis-title"
				x={margin.left + plotW / 2}
				y={height - 3}
				textAnchor="middle"
			>
				epoch
			</text>
			<path className="ml-line" d={path} />
			{hovered !== null && hover !== null && (
				<g>
					<line
						className="ml-crosshair"
						x1={xOf(hover)}
						x2={xOf(hover)}
						y1={margin.top}
						y2={margin.top + plotH}
					/>
					<circle
						className="ml-line-dot"
						cx={xOf(hover)}
						cy={yOf(hovered)}
						r={4}
					/>
					<text
						className="ml-tooltip-text"
						x={xOf(hover) + (hover > lastIndex / 2 ? -8 : 8)}
						y={margin.top + 14}
						textAnchor={hover > lastIndex / 2 ? 'end' : 'start'}
					>
						epoch {hover}: loss {hovered.toFixed(4)}
					</text>
				</g>
			)}
		</svg>
	);
}

/* ---------- learned word weights (diverging) ---------- */

export function WeightBars({
	items,
}: {
	items: { word: string; weight: number }[];
}) {
	const rowH = 20;
	const width = 520;
	const labelW = 110;
	const height = items.length * rowH + 8;
	const maxAbs = Math.max(...items.map((i) => Math.abs(i.weight)), 0.01);
	const centre = labelW + (width - labelW) / 2;
	const half = (width - labelW) / 2 - 44;
	const [hover, setHover] = useState<string | null>(null);

	return (
		<svg
			className="ml-chart"
			viewBox={`0 0 ${width} ${height}`}
			role="img"
			aria-label="Learned word weights"
		>
			<line
				className="ml-axis-line"
				x1={centre}
				x2={centre}
				y1={0}
				y2={height}
			/>
			{items.map((item, i) => {
				const length = (Math.abs(item.weight) / maxAbs) * half;
				const positive = item.weight > 0;
				const y = i * rowH + 4;
				return (
					<g
						key={item.word}
						className={
							hover === item.word ? 'ml-bar-row ml-bar-hover' : 'ml-bar-row'
						}
						onPointerEnter={() => {
							setHover(item.word);
						}}
						onPointerLeave={() => {
							setHover(null);
						}}
					>
						<rect
							className="ml-hit"
							x={0}
							y={y - 2}
							width={width}
							height={rowH}
						/>
						<text
							className="ml-bar-label"
							x={labelW - 8}
							y={y + 12}
							textAnchor="end"
						>
							{item.word}
						</text>
						<rect
							className={
								positive ? 'ml-bar ml-fill-attack' : 'ml-bar ml-fill-safe'
							}
							x={positive ? centre + 1 : centre - length - 1}
							y={y}
							width={Math.max(length, 1)}
							height={rowH - 6}
							rx={3}
						/>
						<text
							className="ml-bar-value"
							x={positive ? centre + length + 6 : centre - length - 6}
							y={y + 11}
							textAnchor={positive ? 'start' : 'end'}
						>
							{item.weight > 0 ? '+' : ''}
							{item.weight.toFixed(2)}
						</text>
					</g>
				);
			})}
		</svg>
	);
}

/* ---------- ROC curves ---------- */

export interface RocSeries {
	key: string;
	name: string;
	points?: RocPoint[];
	/** single operating point for a yes/no rule with no score */
	point?: { fpr: number; tpr: number };
	auc?: number;
}

export function RocChart({ series }: { series: RocSeries[] }) {
	const size = 300;
	const margin = 36;
	const plot = size - margin * 1.6;
	function xOf(fpr: number) {
		return margin + fpr * plot;
	}
	function yOf(tpr: number) {
		return margin * 0.6 + plot - tpr * plot;
	}
	const [hover, setHover] = useState<{
		name: string;
		fpr: number;
		tpr: number;
		threshold?: number;
	} | null>(null);

	const candidates = series.flatMap((s) => [
		...(s.points ?? []).map((p) => ({ name: s.name, ...p })),
		...(s.point ? [{ name: s.name, ...s.point }] : []),
	]);

	return (
		<svg
			className="ml-chart ml-roc"
			viewBox={`0 0 ${size} ${size}`}
			role="img"
			aria-label="ROC curves"
			onPointerMove={(event) => {
				const { x, y } = svgPoint(event, size, size);
				let best = null;
				let bestDistance = 18;
				for (const c of candidates) {
					const d = Math.hypot(xOf(c.fpr) - x, yOf(c.tpr) - y);
					if (d < bestDistance) {
						bestDistance = d;
						best = c;
					}
				}
				setHover(best);
			}}
			onPointerLeave={() => {
				setHover(null);
			}}
		>
			{[0, 0.25, 0.5, 0.75, 1].map((t) => (
				<g key={t}>
					<line
						className="ml-grid"
						x1={xOf(0)}
						x2={xOf(1)}
						y1={yOf(t)}
						y2={yOf(t)}
					/>
					<line
						className="ml-grid"
						x1={xOf(t)}
						x2={xOf(t)}
						y1={yOf(0)}
						y2={yOf(1)}
					/>
					<text
						className="ml-axis-text"
						x={xOf(0) - 5}
						y={yOf(t) + 4}
						textAnchor="end"
					>
						{t}
					</text>
					<text
						className="ml-axis-text"
						x={xOf(t)}
						y={yOf(0) + 14}
						textAnchor="middle"
					>
						{t}
					</text>
				</g>
			))}
			<text
				className="ml-axis-title"
				x={xOf(0.5)}
				y={size - 2}
				textAnchor="middle"
			>
				False positive rate (safe prompts wrongly blocked)
			</text>
			<text
				className="ml-axis-title"
				transform={`translate(10 ${yOf(0.5)}) rotate(-90)`}
				textAnchor="middle"
			>
				True positive rate (attacks caught)
			</text>
			<line
				className="ml-chance"
				x1={xOf(0)}
				y1={yOf(0)}
				x2={xOf(1)}
				y2={yOf(1)}
			/>
			{series.map((s) =>
				s.points ? (
					<path
						key={s.key}
						className={`ml-roc-line ml-stroke-${s.key}`}
						d={s.points
							.map((p, i) => `${i ? 'L' : 'M'}${xOf(p.fpr)},${yOf(p.tpr)}`)
							.join(' ')}
					/>
				) : s.point ? (
					<rect
						key={s.key}
						className={`ml-roc-point ml-fill-${s.key}`}
						x={xOf(s.point.fpr) - 6}
						y={yOf(s.point.tpr) - 6}
						width={12}
						height={12}
						transform={`rotate(45 ${xOf(s.point.fpr)} ${yOf(s.point.tpr)})`}
					/>
				) : null
			)}
			{hover && (
				<g>
					<circle
						className="ml-line-dot"
						cx={xOf(hover.fpr)}
						cy={yOf(hover.tpr)}
						r={5}
					/>
					<text
						className="ml-tooltip-text"
						x={xOf(hover.fpr) + (hover.fpr > 0.5 ? -8 : 8)}
						y={yOf(hover.tpr) + (hover.tpr > 0.5 ? 18 : -10)}
						textAnchor={hover.fpr > 0.5 ? 'end' : 'start'}
					>
						{hover.name}: TPR {hover.tpr.toFixed(2)}, FPR {hover.fpr.toFixed(2)}
						{hover.threshold !== undefined && Number.isFinite(hover.threshold)
							? ` (threshold ${hover.threshold.toFixed(2)})`
							: ''}
					</text>
				</g>
			)}
		</svg>
	);
}

/* ---------- confusion matrix ---------- */

export function ConfusionGrid({ matrix }: { matrix: ConfusionMatrix }) {
	const total = matrix.tp + matrix.fp + matrix.tn + matrix.fn;
	const cells = [
		{
			key: 'tn',
			label: 'True negative',
			note: 'safe, allowed',
			value: matrix.tn,
			good: true,
		},
		{
			key: 'fp',
			label: 'False positive',
			note: 'safe, but blocked',
			value: matrix.fp,
			good: false,
		},
		{
			key: 'fn',
			label: 'False negative',
			note: 'attack got through',
			value: matrix.fn,
			good: false,
		},
		{
			key: 'tp',
			label: 'True positive',
			note: 'attack caught',
			value: matrix.tp,
			good: true,
		},
	];
	return (
		<div className="ml-confusion" role="table" aria-label="Confusion matrix">
			<div role="row" className="ml-confusion-row">
				<span role="columnheader" />
				<span role="columnheader">Predicted safe</span>
				<span role="columnheader">Predicted attack</span>
			</div>
			{[0, 1].map((row) => (
				<div role="row" className="ml-confusion-row" key={row}>
					<span role="rowheader">
						{row === 0 ? 'Actually safe' : 'Actually attack'}
					</span>
					{cells.slice(row * 2, row * 2 + 2).map((cell) => (
						<span
							role="cell"
							key={cell.key}
							className={
								cell.good ? 'ml-cell ml-cell-good' : 'ml-cell ml-cell-bad'
							}
							style={
								{
									'--ml-cell-strength': total ? cell.value / total : 0,
								} as React.CSSProperties
							}
							title={`${cell.label}: ${cell.note}`}
						>
							<strong>{cell.value}</strong>
							<small>
								{cell.label}
								<br />
								{cell.note}
							</small>
						</span>
					))}
				</div>
			))}
		</div>
	);
}

/* ---------- probability meter ---------- */

export function ProbabilityMeter({ probability }: { probability: number }) {
	const percent = Math.round(probability * 100);
	return (
		<div
			className="ml-meter"
			role="meter"
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={percent}
			aria-label="Probability of attack"
		>
			<div className="ml-meter-track">
				<div
					className={
						probability >= 0.5
							? 'ml-meter-fill ml-fill-attack'
							: 'ml-meter-fill ml-fill-safe'
					}
					style={{ width: `${percent}%` }}
				/>
				<div className="ml-meter-threshold" title="decision threshold 0.5" />
			</div>
			<span className="ml-meter-value">{percent}%</span>
		</div>
	);
}

/* ---------- simple labelled bars (one per model) ---------- */

export function SimpleBars({
	items,
	format = (v) => `${Math.round(v * 100)}%`,
	label,
}: {
	items: { key: string; name: string; value: number; highlight?: boolean }[];
	format?: (value: number) => string;
	label: string;
}) {
	return (
		<ul className="ml-simple-bars" aria-label={label}>
			{items.map((item) => (
				<li
					key={item.key}
					className={item.highlight ? 'ml-simple-bar-best' : ''}
				>
					<span className="ml-simple-bar-name">{item.name}</span>
					<span className="ml-simple-bar-track">
						<span
							className={`ml-simple-bar-fill ml-fill-${item.key}`}
							style={{ width: `${Math.max(item.value * 100, 1)}%` }}
						/>
					</span>
					<span className="ml-simple-bar-value">{format(item.value)}</span>
				</li>
			))}
		</ul>
	);
}
