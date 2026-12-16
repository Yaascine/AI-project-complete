import { useMemo, useState } from 'react';

import { GuardVerdict, SvmGuardFile } from '@src/ml/guardModel';

import ZoomControls from './ZoomControls';
import { DOT_R, Hovered, niceStep } from './guardLabUtils';
import { usePanZoom } from './usePanZoom';

// size of the plot before zooming (it is fitted to the canvas)
const PLOT_W = 1000;
const PLOT_H = 520;

function ticksBetween(from: number, to: number, count: number) {
	const step = niceStep((to - from) / Math.max(2, count));
	const ticks: number[] = [];
	for (let t = Math.ceil(from / step) * step; t <= to; t += step) {
		ticks.push(Math.abs(t) < step / 1e6 ? 0 : t);
	}
	return ticks;
}

/**
 * The SVM's map. Left-right is the SVM's score, so its line (score 0) and
 * the edges of its "street" (score ±1) are straight up-and-down lines.
 * Up-down is the main direction of the data (PCA), which spreads the
 * messages out so you can see them.
 */
function SvmMap({
	guard,
	marks,
	probe,
}: {
	guard: SvmGuardFile;
	marks: { text: string; verdict: GuardVerdict }[];
	probe: string | null;
}) {
	const [hovered, setHovered] = useState<Hovered | null>(null);

	const range = useMemo(() => {
		const xs = [
			...guard.samples.map((s) => s.score),
			...marks.map((m) => m.verdict.score),
		];
		const ys = [
			...guard.samples.map((s) => s.y ?? 0),
			...marks.map((m) => m.verdict.y ?? 0),
		];
		const padY = (Math.max(...ys) - Math.min(...ys)) * 0.06 || 0.5;
		return {
			minX: Math.min(...xs, -3) - 0.3,
			maxX: Math.max(...xs, 3) + 0.3,
			minY: Math.min(...ys) - padY,
			maxY: Math.max(...ys) + padY,
		};
	}, [guard.samples, marks]);

	const panZoom = usePanZoom(PLOT_W, PLOT_H, guard, {
		minZoom: 0.1,
		maxZoom: 40,
	});
	const { view, size } = panZoom;

	// data → screen pixels. Only positions are scaled, so zooming in spreads
	// the dots apart while they stay the same size.
	const unitX = PLOT_W / (range.maxX - range.minX);
	const unitY = PLOT_H / (range.maxY - range.minY);
	function toScreenX(z: number) {
		return view.x + (z - range.minX) * unitX * view.k;
	}
	function toScreenY(y: number) {
		return view.y + (range.maxY - y) * unitY * view.k;
	}
	function toDataX(px: number) {
		return (px - view.x) / (unitX * view.k) + range.minX;
	}

	const blockX = toScreenX(guard.threshold);
	const xTicks = ticksBetween(
		toDataX(0),
		toDataX(size.width),
		size.width / 110
	);

	function vertical(x: number, className: string) {
		return <line className={className} x1={x} x2={x} y1={0} y2={size.height} />;
	}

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
					aria-label="SVM map: score left to right, main direction of the data up and down"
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
					{xTicks.map((t) => (
						<g key={`x${t}`}>
							{vertical(toScreenX(t), 'ml-grid-line')}
							<text
								className="ml-tick-label"
								x={toScreenX(t)}
								y={size.height - 8}
								textAnchor="middle"
							>
								{Number(t.toPrecision(3))}
							</text>
						</g>
					))}
					<rect
						className="ml-svm-street"
						x={toScreenX(-1)}
						y={0}
						width={Math.max(0, toScreenX(1) - toScreenX(-1))}
						height={size.height}
					/>
					{vertical(toScreenX(-1), 'ml-margin-line')}
					{vertical(toScreenX(1), 'ml-margin-line')}
					{vertical(toScreenX(0), 'ml-svm-line')}
					{vertical(blockX, 'ml-boundary')}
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
						const cx = toScreenX(s.score);
						if (cx < -DOT_R || cx > size.width + DOT_R) return null;
						const cy = toScreenY(s.y ?? 0);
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
										label: `${outcome} · score ${s.score.toFixed(2)}${s.supportVector ? ' · inside the margin' : ''}`,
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
						const cy = toScreenY(mark.verdict.y ?? 0);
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
										label: `your message · score ${mark.verdict.score.toFixed(2)} · ${mark.verdict.blocked ? 'blocked' : 'passes'}`,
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
						SVM score →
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

export default SvmMap;
