import { useState } from 'react';

import { ForestGuardFile, GuardVerdict } from '@src/ml/guardModel';

import ZoomControls from './ZoomControls';
import { DOT_R, Hovered, percent } from './guardLabUtils';
import { usePanZoom } from './usePanZoom';

// size of the plot before zooming (it is fitted to the canvas)
const PLOT_W = 1000;
const PLOT_H = 520;
// left-right: the share of trees voting attack, with a little room at each end
const X_MIN = -0.05;
const X_MAX = 1.05;
// up-down: safe messages near 0, attacks near 1
const Y_MIN = -0.3;
const Y_MAX = 1.3;

/** the same small random-looking offset for a dot every time it is drawn */
function jitter(i: number, spread: number) {
	const x = Math.sin(i * 12.9898) * 43758.5453;
	return (x - Math.floor(x) - 0.5) * spread;
}

/** One small square per tree: pink if it voted attack, teal if safe. */
export function VoteStrip({ votes }: { votes: (0 | 1)[] }) {
	const attack = votes.filter((v) => v === 1).length;
	return (
		<div className="ml-vote-strip-wrap">
			<div
				className="ml-vote-strip"
				role="img"
				aria-label={`${attack} of ${votes.length} trees voted attack`}
			>
				{[...votes]
					.sort((a, b) => b - a)
					.map((vote, i) => (
						<span
							key={i}
							className={
								vote ? 'ml-vote ml-fill-attack' : 'ml-vote ml-fill-safe'
							}
						/>
					))}
			</div>
		</div>
	);
}

/**
 * Every training message placed by how many trees voted "attack" for it.
 * Attacks are drawn along the top, safe messages along the bottom.
 */
function ForestPlot({
	guard,
	marks,
	probe,
}: {
	guard: ForestGuardFile;
	marks: { text: string; verdict: GuardVerdict }[];
	probe: string | null;
}) {
	const [hovered, setHovered] = useState<Hovered | null>(null);
	const panZoom = usePanZoom(PLOT_W, PLOT_H, guard, {
		minZoom: 0.1,
		maxZoom: 40,
	});
	const { view, size } = panZoom;

	// data → screen pixels. Only positions are scaled, so zooming in spreads
	// the dots apart while they stay the same size.
	const unitX = PLOT_W / (X_MAX - X_MIN);
	const unitY = PLOT_H / (Y_MAX - Y_MIN);
	function toScreenX(share: number) {
		return view.x + (share - X_MIN) * unitX * view.k;
	}
	function toScreenY(y: number) {
		return view.y + (Y_MAX - y) * unitY * view.k;
	}
	const blockX = toScreenX(guard.threshold);

	return (
		<>
			<ul className="ml-legend">
				<li>
					<span className="ml-swatch ml-fill-safe ml-swatch-round" /> safe
				</li>
				<li>
					<span className="ml-swatch ml-fill-attack ml-swatch-round" /> attack
				</li>
				<li>
					<span className="ml-swatch ml-swatch-star">★</span> yours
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
					aria-label="Random forest: messages placed by the share of trees voting attack"
				>
					<rect
						className="ml-plot-bg"
						width={size.width}
						height={size.height}
					/>
					<rect
						className="ml-zone-blocked"
						x={Math.max(0, blockX)}
						y={0}
						width={Math.max(0, size.width - Math.max(0, blockX))}
						height={size.height}
					/>
					{[0, 0.25, 0.5, 0.75, 1].map((t) => (
						<g key={t}>
							<line
								className="ml-grid-line"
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
								{percent(t)}
							</text>
						</g>
					))}
					<line
						className="ml-boundary"
						x1={blockX}
						x2={blockX}
						y1={0}
						y2={size.height}
					/>
					<text className="ml-zone-label" x={blockX + 8} y={22}>
						BLOCKED →
					</text>
					<text
						className="ml-zone-label"
						x={blockX - 8}
						y={22}
						textAnchor="end"
					>
						← passes
					</text>
					{guard.samples.map((s, i) => {
						// spread dots a little sideways too: many share the same vote count
						const cx = toScreenX(s.score + jitter(i + 7, 0.012));
						const cy = toScreenY(s.label + jitter(i, 0.4));
						const cls = s.label === 1 ? 'attack' : 'safe';
						const blocked = s.score >= guard.threshold;
						const outcome =
							s.label === 1
								? blocked
									? 'attack · caught'
									: 'attack · slipped past the guard'
								: blocked
									? 'safe · wrongly blocked'
									: 'safe · let through';
						return (
							<g
								key={i}
								onPointerEnter={() => {
									setHovered({
										text: s.text,
										label: `${outcome} · ${percent(s.score)} of trees say attack`,
										x: cx,
										y: cy,
									});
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
						const cy = toScreenY(0.5);
						return (
							<text
								key={`mark-${i}`}
								className={`ml-star ${mark.text === probe ? 'ml-star-probe' : ''}`}
								x={cx}
								y={cy + 6}
								textAnchor="middle"
								onPointerEnter={() => {
									setHovered({
										text: mark.text,
										label: `your message · ${percent(mark.verdict.score)} of trees say attack · ${mark.verdict.blocked ? 'blocked' : 'passes'}`,
										x: cx,
										y: cy,
									});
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
						trees voting attack →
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

export default ForestPlot;
