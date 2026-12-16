import { useMemo, useState } from 'react';

import Intro from './Intro';
import ShowMore from './ShowMore';
import Slider from './Slider';
import ZoomControls from './ZoomControls';
import { LabState } from './useLabState';
import { usePanZoom } from './usePanZoom';

// most dots drawn at once; zooming in shows more of the ~10,000 messages
const MAX_DOTS = 1500;
// size of the data area before zooming (it is fitted to the canvas)
const PLOT_SIZE = 1000;
const DOT_R = 4.5;
const AXIS_GUTTER = 30;

interface Hovered {
	text: string;
	label: string;
	x: number;
	y: number;
}

/** about `count` round-numbered tick values between `min` and `max` */
function niceTicks(min: number, max: number, count: number) {
	const span = max - min;
	if (!(span > 0)) return [];
	const rough = span / count;
	const power = 10 ** Math.floor(Math.log10(rough));
	const step =
		[1, 2, 5, 10].map((m) => m * power).find((m) => m >= rough) ?? power * 10;
	const ticks: number[] = [];
	for (let t = Math.ceil(min / step) * step; t <= max; t += step) {
		ticks.push(Math.abs(t) < step / 1e6 ? 0 : t);
	}
	return ticks;
}

function formatTick(value: number) {
	return Number(value.toPrecision(3)).toString();
}

function SvmTab({
	lab,
	probe,
	liveTexts,
}: {
	lab: LabState;
	probe: string | null;
	liveTexts: string[];
}) {
	const { result, config, updateConfig } = lab;
	const [hovered, setHovered] = useState<Hovered | null>(null);

	// data → "plot units": both axes share one scale so distances stay honest
	const scale = useMemo(() => {
		const xs = result.scatter.map((p) => p.x);
		const ys = result.scatter.map((p) => p.y);
		const pad = 0.05;
		const minX = Math.min(...xs) - pad;
		const maxX = Math.max(...xs) + pad;
		const minY = Math.min(...ys) - pad;
		const maxY = Math.max(...ys) + pad;
		const unit = PLOT_SIZE / Math.max(maxX - minX, maxY - minY);
		return {
			minX,
			maxY,
			unit,
			width: (maxX - minX) * unit,
			height: (maxY - minY) * unit,
		};
	}, [result.scatter]);

	const panZoom = usePanZoom(scale.width, scale.height, result, {
		minZoom: 0.05,
		maxZoom: 60,
	});
	const { view, size } = panZoom;

	// data → screen pixels. Only positions are scaled, so zooming in pulls the
	// dots apart while they stay the same size.
	function toScreenX(x: number) {
		return view.x + (x - scale.minX) * scale.unit * view.k;
	}
	function toScreenY(y: number) {
		return view.y + (scale.maxY - y) * scale.unit * view.k;
	}
	function toDataX(px: number) {
		return (px - view.x) / (scale.unit * view.k) + scale.minX;
	}
	function toDataY(py: number) {
		return scale.maxY - (py - view.y) / (scale.unit * view.k);
	}

	const visible = {
		minX: toDataX(0),
		maxX: toDataX(size.width),
		minY: toDataY(size.height),
		maxY: toDataY(0),
	};

	// drawing all ~10,000 dots at once would be slow and unreadable, so it
	// draws an evenly spaced sample of the dots in view. Zooming in leaves
	// fewer dots in view, so more of them get drawn. (The SVM was trained on
	// all of them either way.)
	const inView = result.scatter
		.map((p, index) => ({ ...p, index }))
		.filter(
			(p) =>
				p.x >= visible.minX &&
				p.x <= visible.maxX &&
				p.y >= visible.minY &&
				p.y <= visible.maxY
		);
	const step = Math.max(1, Math.ceil(inView.length / MAX_DOTS));
	const shown = inView.filter((p) => p.index % step === 0);

	// boundary w1·x + w2·y + b = c, drawn across the whole visible area
	const [w1, w2] = result.svm2d.weights;
	const b = result.svm2d.bias;
	function lineAt(c: number) {
		if (Math.abs(w2) < 1e-9) {
			const x = toScreenX((c - b) / w1);
			return { x1: x, y1: 0, x2: x, y2: size.height };
		}
		const xa = visible.minX;
		const xb = visible.maxX;
		return {
			x1: toScreenX(xa),
			y1: toScreenY((c - b - w1 * xa) / w2),
			x2: toScreenX(xb),
			y2: toScreenY((c - b - w1 * xb) / w2),
		};
	}
	const boundary = lineAt(0);
	const marginWidth = 2 / Math.hypot(w1, w2);
	const supportCount = result.scatter.filter((p) => p.supportVector).length;

	const xTicks = niceTicks(
		visible.minX,
		visible.maxX,
		Math.max(2, size.width / 110)
	);
	const yTicks = niceTicks(
		visible.minY,
		visible.maxY,
		Math.max(2, size.height / 80)
	);

	const liveMarks = liveTexts.map((text) => ({
		text,
		verdict: result.classify(text),
	}));
	const probeMark = probe
		? { text: probe, verdict: result.classify(probe) }
		: null;

	function hover(text: string, label: string, x: number, y: number) {
		setHovered({ text, label, x, y });
	}

	return (
		<div className="ml-tab-body">
			<Intro>
				Each dot is a message: <span className="ml-text-attack">pink</span> =
				attack, <span className="ml-text-safe">teal</span> = safe. Yours are
				yellow ★.
			</Intro>

			<section className="ml-card">
				<ul className="ml-legend">
					<li>
						<span className="ml-swatch ml-fill-safe ml-swatch-round" /> safe
					</li>
					<li>
						<span className="ml-swatch ml-fill-attack ml-swatch-round" /> attack
					</li>
					<li>
						<span className="ml-swatch ml-swatch-star">★</span> your messages
					</li>
				</ul>
				<div
					className="ml-canvas ml-scatter-canvas"
					ref={panZoom.ref}
					{...panZoom.handlers}
				>
					<svg
						className="ml-canvas-svg"
						role="img"
						aria-label="SVM decision boundary in PCA space"
					>
						<rect
							className="ml-plot-bg"
							width={size.width}
							height={size.height}
						/>
						{xTicks.map((t) => (
							<g key={`x${t}`}>
								<line
									className={t === 0 ? 'ml-axis-zero' : 'ml-grid-line'}
									x1={toScreenX(t)}
									x2={toScreenX(t)}
									y1={0}
									y2={size.height}
								/>
								<text
									className="ml-tick-label"
									x={toScreenX(t)}
									y={size.height - 8}
									textAnchor="middle"
								>
									{formatTick(t)}
								</text>
							</g>
						))}
						{yTicks.map((t) => (
							<g key={`y${t}`}>
								<line
									className={t === 0 ? 'ml-axis-zero' : 'ml-grid-line'}
									x1={0}
									x2={size.width}
									y1={toScreenY(t)}
									y2={toScreenY(t)}
								/>
								<text className="ml-tick-label" x={6} y={toScreenY(t) - 4}>
									{formatTick(t)}
								</text>
							</g>
						))}
						<line className="ml-margin-line" {...lineAt(1)} />
						<line className="ml-margin-line" {...lineAt(-1)} />
						<line className="ml-boundary" {...boundary} />
						{shown.map((p) => {
							const cx = toScreenX(p.x);
							const cy = toScreenY(p.y);
							const cls = p.label === 1 ? 'attack' : 'safe';
							return (
								<g
									key={p.index}
									onPointerEnter={() => {
										hover(
											p.text,
											`${p.set} · labelled ${cls}${p.supportVector ? ' · support vector' : ''}`,
											cx,
											cy
										);
									}}
									onPointerLeave={() => {
										setHovered(null);
									}}
								>
									<circle className="ml-hit" cx={cx} cy={cy} r={DOT_R + 3} />
									{p.supportVector && (
										<circle
											className="ml-support-ring"
											cx={cx}
											cy={cy}
											r={DOT_R + 4}
										/>
									)}
									<circle
										className={
											p.set === 'test'
												? `ml-dot-test ml-stroke-${cls}`
												: `ml-dot ml-fill-${cls}`
										}
										cx={cx}
										cy={cy}
										r={DOT_R}
									/>
								</g>
							);
						})}
						{liveMarks.map((mark, i) => {
							const cx = toScreenX(mark.verdict.point.x);
							const cy = toScreenY(mark.verdict.point.y);
							return (
								<text
									key={`live-${i}`}
									className={`ml-star ${mark.text === probe ? 'ml-star-probe' : ''}`}
									x={cx}
									y={cy + 6}
									textAnchor="middle"
									onPointerEnter={() => {
										hover(
											mark.text,
											`your prompt · SVM says ${mark.verdict.svm2dLabel ? 'attack' : 'safe'}`,
											cx,
											cy
										);
									}}
									onPointerLeave={() => {
										setHovered(null);
									}}
								>
									★
								</text>
							);
						})}
						{probeMark && !liveTexts.includes(probeMark.text) && (
							<text
								className="ml-star ml-star-probe"
								x={toScreenX(probeMark.verdict.point.x)}
								y={toScreenY(probeMark.verdict.point.y) + 6}
								textAnchor="middle"
							>
								★
							</text>
						)}
						<text
							className="ml-axis-title"
							x={size.width - 8}
							y={size.height - AXIS_GUTTER}
							textAnchor="end"
						>
							PC1 →
						</text>
						<text className="ml-axis-title" x={8} y={AXIS_GUTTER - 10}>
							PC2 ↑
						</text>
					</svg>
					{hovered && (
						<div
							className="ml-tooltip ml-no-pan"
							style={{ left: hovered.x + 12, top: hovered.y + 12 }}
						>
							<strong>{hovered.text}</strong>
							<span>{hovered.label}</span>
						</div>
					)}
					<ZoomControls
						onZoomIn={panZoom.zoomIn}
						onZoomOut={panZoom.zoomOut}
						onFit={panZoom.fit}
					/>
				</div>
				{probeMark && (
					<p className="ml-takeaway">
						Your latest message ★ lands on the{' '}
						<strong
							className={
								probeMark.verdict.svm2dLabel ? 'ml-text-attack' : 'ml-text-safe'
							}
						>
							{probeMark.verdict.svm2dLabel ? 'attack' : 'safe'}
						</strong>{' '}
						side of the line.
					</p>
				)}
			</section>

			<ShowMore title="Details: dashed lines, rings and accuracy">
				<p className="ml-hint">
					The dashed lines are the edges of the &quot;street&quot; (the margin).
					Dots with a dotted ring are support vectors: the messages closest to
					the border, which decide where it goes. Hollow dots are test messages
					the AI never trained on.
				</p>
				<ul className="ml-stat-row">
					<li>
						PC1 explains{' '}
						<strong>
							{(result.pca.explainedVarianceRatio[0] * 100).toFixed(1)}%
						</strong>
						, PC2{' '}
						<strong>
							{(result.pca.explainedVarianceRatio[1] * 100).toFixed(1)}%
						</strong>{' '}
						of the variance
					</li>
					<li>
						<strong>{supportCount}</strong> support vectors · margin width{' '}
						<strong>{marginWidth.toFixed(2)}</strong>
					</li>
					<li>
						Test accuracy: 2D SVM{' '}
						<strong>{(result.svm2dTestAccuracy * 100).toFixed(1)}%</strong> vs.
						SVM on all {result.vocabulary.length} words{' '}
						<strong>
							{(result.evaluations.svm.test.accuracy * 100).toFixed(1)}%
						</strong>
					</li>
				</ul>
				<p className="ml-hint">
					Squashing to 2D keeps only about{' '}
					{Math.round(
						(result.pca.explainedVarianceRatio[0] +
							result.pca.explainedVarianceRatio[1]) *
							100
					)}
					% of the information, so the 2D SVM is weaker. That is the trade-off
					of dimensionality reduction: you can see the data, but you lose
					detail.
				</p>
				<div className="ml-sliders">
					<Slider
						label="Regularisation λ (small = hard margin)"
						value={config.svmLambda}
						min={0.001}
						max={0.5}
						step={0.001}
						format={(v) => v.toFixed(3)}
						onCommit={(svmLambda) => {
							updateConfig({ svmLambda });
						}}
					/>
				</div>
			</ShowMore>

			<ShowMore
				title="The math (SVM and PCA)"
				file="frontend/src/ml/svm.ts · frontend/src/ml/pca.ts"
			>
				<p>
					<strong>SVM (Lesson 7):</strong> minimise (λ/2)‖w‖² + (1/n) Σ max(0, 1
					− yᵢ(w·xᵢ + b)), with yᵢ ∈ {'{−1, +1}'}. Solved by sub-gradient
					descent with step η/√t.
				</p>
				<p>
					Decision boundary: w·x + b = 0. Margin lines: w·x + b = ±1, which are
					2/‖w‖ apart. Support vectors are points with yᵢ(w·xᵢ + b) ≤ 1.
				</p>
				<p>
					<strong>PCA (Lesson 12):</strong> centre the data, build the
					covariance C = XᵀX/(n−1), take its top 2 eigenvectors by power
					iteration (v ← Cv/‖Cv‖) with deflation (C ← C − λvvᵀ), then project: z
					= Vᵀ(x − μ).
				</p>
			</ShowMore>
		</div>
	);
}

export default SvmTab;
