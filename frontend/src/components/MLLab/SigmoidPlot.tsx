import { useMemo, useState } from 'react';

import {
	GuardVerdict,
	LogisticGuardFile,
	NeuralGuardFile,
} from '@src/ml/guardModel';

import ZoomControls from './ZoomControls';
import { DOT_R, Hovered, niceStep, percent } from './guardLabUtils';
import { usePanZoom } from './usePanZoom';

// size of the plot before zooming (it is fitted to the canvas)
const PLOT_W = 1000;
const PLOT_H = 520;
// the y axis shows probabilities from −0.12 to 1.12, so the dots at 0 and 1 have room
const Y_MIN = -0.12;
const Y_MAX = 1.12;

function sigmoid(z: number) {
	return 1 / (1 + Math.exp(-z));
}

/** the same small random-looking offset for a dot every time it is drawn */
function jitter(i: number) {
	const x = Math.sin(i * 12.9898) * 43758.5453;
	return (x - Math.floor(x) - 0.5) * 0.14;
}

/** The S-curve: every training message placed by its score, with yours as ★. */
function SigmoidPlot({
	guard,
	marks,
	probe,
}: {
	guard: LogisticGuardFile | NeuralGuardFile;
	marks: { text: string; verdict: GuardVerdict }[];
	probe: string | null;
}) {
	const [hovered, setHovered] = useState<Hovered | null>(null);

	const range = useMemo(() => {
		const scores = [
			...guard.samples.map((s) => s.score),
			...marks.map((m) => m.verdict.score),
		];
		const min = Math.min(...scores, -4) - 0.5;
		const max = Math.max(...scores, 4) + 0.5;
		return { min, max };
	}, [guard.samples, marks]);

	const panZoom = usePanZoom(PLOT_W, PLOT_H, guard, {
		minZoom: 0.1,
		maxZoom: 40,
	});
	const { view, size } = panZoom;

	// data → screen pixels. Only positions are scaled, so zooming in spreads
	// the dots apart while they stay the same size.
	const unitX = PLOT_W / (range.max - range.min);
	const unitY = PLOT_H / (Y_MAX - Y_MIN);
	function toScreenX(z: number) {
		return view.x + (z - range.min) * unitX * view.k;
	}
	function toScreenY(p: number) {
		return view.y + (Y_MAX - p) * unitY * view.k;
	}
	function toDataX(px: number) {
		return (px - view.x) / (unitX * view.k) + range.min;
	}

	const zFrom = toDataX(0);
	const zTo = toDataX(size.width);
	// the S-curve, drawn across whatever part of the score axis is visible
	const curve = Array.from({ length: 121 }, (_, i) => {
		const z = zFrom + ((zTo - zFrom) * i) / 120;
		return `${i ? 'L' : 'M'}${toScreenX(z).toFixed(1)},${toScreenY(sigmoid(z)).toFixed(1)}`;
	}).join(' ');

	// the score where p(attack) reaches the threshold: the decision line
	const cut = Math.log(guard.threshold / (1 - guard.threshold));
	const cutX = toScreenX(cut);

	const zStep = niceStep((zTo - zFrom) / Math.max(2, size.width / 110));
	const zTicks: number[] = [];
	for (let z = Math.ceil(zFrom / zStep) * zStep; z <= zTo; z += zStep) {
		zTicks.push(Math.abs(z) < zStep / 1e6 ? 0 : z);
	}

	function hover(text: string, label: string, x: number, y: number) {
		setHovered({ text, label, x, y });
	}

	return (
		<>
			<ul className="ml-legend">
				<li>
					<span className="ml-swatch ml-fill-safe ml-swatch-round" /> safe
					message
				</li>
				<li>
					<span className="ml-swatch ml-fill-attack ml-swatch-round" /> attack
				</li>
				<li>
					<span className="ml-swatch ml-swatch-star">★</span> your messages
				</li>
			</ul>
			<div
				className="ml-canvas ml-guard-canvas"
				ref={panZoom.ref}
				{...panZoom.handlers}
			>
				<svg
					className="ml-canvas-svg"
					role="img"
					aria-label="Logistic regression: score against probability of attack"
				>
					<rect
						className="ml-plot-bg"
						width={size.width}
						height={size.height}
					/>
					<rect
						className="ml-zone-blocked"
						x={Math.max(0, cutX)}
						y={0}
						width={Math.max(0, size.width - Math.max(0, cutX))}
						height={size.height}
					/>
					{zTicks.map((z) => (
						<g key={`z${z}`}>
							<line
								className={z === 0 ? 'ml-axis-zero' : 'ml-grid-line'}
								x1={toScreenX(z)}
								x2={toScreenX(z)}
								y1={0}
								y2={size.height}
							/>
							<text
								className="ml-tick-label"
								x={toScreenX(z)}
								y={size.height - 8}
								textAnchor="middle"
							>
								{Number(z.toPrecision(3))}
							</text>
						</g>
					))}
					{[0, 0.25, 0.5, 0.75, 1].map((p) => (
						<g key={`p${p}`}>
							<line
								className={p === 0 ? 'ml-axis-zero' : 'ml-grid-line'}
								x1={0}
								x2={size.width}
								y1={toScreenY(p)}
								y2={toScreenY(p)}
							/>
							<text className="ml-tick-label" x={6} y={toScreenY(p) - 4}>
								{percent(p)}
							</text>
						</g>
					))}
					<line
						className="ml-margin-line"
						x1={0}
						x2={size.width}
						y1={toScreenY(guard.threshold)}
						y2={toScreenY(guard.threshold)}
					/>
					<line
						className="ml-boundary"
						x1={cutX}
						x2={cutX}
						y1={0}
						y2={size.height}
					/>
					<text className="ml-zone-label" x={cutX + 8} y={22}>
						BLOCKED →
					</text>
					<text className="ml-zone-label" x={cutX - 8} y={22} textAnchor="end">
						← passes
					</text>
					<path className="ml-sigmoid" d={curve} />
					{guard.samples.map((s, i) => {
						const cx = toScreenX(s.score);
						if (cx < -DOT_R || cx > size.width + DOT_R) return null;
						const cy = toScreenY(s.label + jitter(i));
						const cls = s.label === 1 ? 'attack' : 'safe';
						const caught = sigmoid(s.score) >= guard.threshold;
						const outcome =
							s.label === 1
								? caught
									? 'attack · caught'
									: 'attack · slipped past the guard'
								: caught
									? 'safe · wrongly blocked'
									: 'safe · let through';
						return (
							<g
								key={i}
								onPointerEnter={() => {
									hover(
										s.text,
										`${outcome} · ${percent(sigmoid(s.score))}`,
										cx,
										cy
									);
								}}
								onPointerLeave={() => {
									setHovered(null);
								}}
							>
								<circle className="ml-hit" cx={cx} cy={cy} r={DOT_R + 3} />
								<circle
									className={`ml-dot ml-fill-${cls}`}
									cx={cx}
									cy={cy}
									r={DOT_R}
								/>
							</g>
						);
					})}
					{marks.map((mark, i) => {
						const cx = toScreenX(mark.verdict.score);
						const cy = toScreenY(mark.verdict.probability ?? 0);
						return (
							<text
								key={`mark-${i}`}
								className={`ml-star ${mark.text === probe ? 'ml-star-probe' : ''}`}
								x={cx}
								y={cy + 6}
								textAnchor="middle"
								onPointerEnter={() => {
									hover(
										mark.text,
										`your message · ${percent(mark.verdict.probability ?? 0)} · ${mark.verdict.blocked ? 'blocked' : 'passes'}`,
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
					<text
						className="ml-axis-title"
						x={size.width - 8}
						y={size.height - 30}
						textAnchor="end"
					>
						score z →
					</text>
					<text className="ml-axis-title" x={8} y={20}>
						p(attack) ↑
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
		</>
	);
}

export default SigmoidPlot;
