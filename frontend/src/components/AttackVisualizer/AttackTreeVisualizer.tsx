import { KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';

import { LEVEL_NAMES } from '@src/models/level';

import { attackTrace, useAttackTrace } from './attackTraceStore';
import {
	NODE_HEIGHT,
	NODE_WIDTH,
	PositionedEdge,
	PositionedNode,
	buildAttackTree,
	computeStats,
	layoutTree,
} from './attackTree';

import './AttackTreeVisualizer.css';

interface ViewTransform {
	x: number;
	y: number;
	k: number;
}

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2.5;
const FIT_PADDING = 40;
// never auto-fit smaller than this, or the node text gets too small to read
const READABLE_ZOOM = 0.75;
// pointer must move this far before a press counts as a pan, not a click
const DRAG_THRESHOLD = 4;

function clampZoom(k: number) {
	return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, k));
}

function edgePath(edge: PositionedEdge) {
	const startX = edge.from.x + NODE_WIDTH;
	const startY = edge.from.y + NODE_HEIGHT / 2;
	const endX = edge.to.x;
	const endY = edge.to.y + NODE_HEIGHT / 2;
	const midX = (startX + endX) / 2;
	return `M ${startX} ${startY} C ${midX} ${startY}, ${midX} ${endY}, ${endX} ${endY}`;
}

const LEGEND: { kind: string; label: string }[] = [
	{ kind: 'attempt', label: 'Prompt' },
	{ kind: 'check-pass', label: 'Defence passed' },
	{ kind: 'check-block', label: 'Defence blocked' },
	{ kind: 'llm', label: 'LLM / tool' },
	{ kind: 'email', label: 'Email sent' },
	{ kind: 'win', label: 'Goal reached' },
];

function AttackTreeVisualizer({ currentLevel }: { currentLevel: LEVEL_NAMES }) {
	const branches = useAttackTrace(currentLevel);
	const tree = useMemo(
		() => buildAttackTree(currentLevel, branches),
		[currentLevel, branches]
	);
	const layout = useMemo(() => layoutTree(tree), [tree]);
	const stats = useMemo(() => computeStats(branches), [branches]);

	const canvasRef = useRef<HTMLDivElement>(null);
	const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
	const [view, setView] = useState<ViewTransform>({ x: 0, y: 0, k: 1 });
	const [isFollowing, setIsFollowing] = useState(true);
	const [selectedId, setSelectedId] = useState<string | null>(null);
	const [showExplainer, setShowExplainer] = useState(false);
	const dragState = useRef<{
		startX: number;
		startY: number;
		viewX: number;
		viewY: number;
		moved: boolean;
	} | null>(null);
	const suppressClick = useRef(false);
	const seenNodeIds = useRef(new Set<string>());

	// nodes not seen before get an entrance animation
	const newNodeIds = useMemo(() => {
		const fresh = new Set<string>();
		layout.nodes.forEach(({ node }) => {
			if (!seenNodeIds.current.has(node.id)) fresh.add(node.id);
		});
		return fresh;
	}, [layout]);
	useEffect(() => {
		newNodeIds.forEach((id) => seenNodeIds.current.add(id));
	}, [newNodeIds]);

	// track the canvas size
	useEffect(() => {
		const element = canvasRef.current;
		if (!element) return;
		const observer = new ResizeObserver(([entry]) => {
			setCanvasSize({
				width: entry.contentRect.width,
				height: entry.contentRect.height,
			});
		});
		observer.observe(element);
		return () => {
			observer.disconnect();
		};
	}, []);

	// Show the whole tree, unless that would make the text too small to read.
	// Then keep a readable zoom, start from the left (the goal) and show the
	// bottom rows, where the newest prompts appear. Zoom out (−) to see it all.
	function fitView() {
		if (!canvasSize.width || !canvasSize.height) return;
		const availableWidth = canvasSize.width - FIT_PADDING * 2;
		const availableHeight = canvasSize.height - FIT_PADDING * 2;
		const k = clampZoom(
			Math.max(
				Math.min(
					availableWidth / layout.width,
					availableHeight / layout.height,
					1.3
				),
				READABLE_ZOOM
			)
		);
		setView({
			k,
			x:
				layout.width * k <= availableWidth
					? (canvasSize.width - layout.width * k) / 2
					: FIT_PADDING,
			y:
				layout.height * k <= availableHeight
					? (canvasSize.height - layout.height * k) / 2
					: canvasSize.height - FIT_PADDING - layout.height * k,
		});
	}

	// follow the tree as it grows, until the player pans or zooms by hand
	useEffect(() => {
		if (isFollowing) fitView();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [layout, canvasSize, isFollowing]);

	// a different level shows a different tree
	useEffect(() => {
		setSelectedId(null);
		setIsFollowing(true);
	}, [currentLevel]);

	function zoomAt(factor: number, pointX: number, pointY: number) {
		setIsFollowing(false);
		setView((current) => {
			const k = clampZoom(current.k * factor);
			const ratio = k / current.k;
			return {
				k,
				x: pointX - (pointX - current.x) * ratio,
				y: pointY - (pointY - current.y) * ratio,
			};
		});
	}

	function zoomFromCentre(factor: number) {
		zoomAt(factor, canvasSize.width / 2, canvasSize.height / 2);
	}

	// native listener: React's wheel handler is passive and cannot preventDefault
	useEffect(() => {
		const element = canvasRef.current;
		if (!element) return;
		function onWheel(event: WheelEvent) {
			event.preventDefault();
			const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
			zoomAt(
				Math.exp(-event.deltaY * 0.0015),
				event.clientX - rect.left,
				event.clientY - rect.top
			);
		}
		element.addEventListener('wheel', onWheel, { passive: false });
		return () => {
			element.removeEventListener('wheel', onWheel);
		};
	}, []);

	function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
		if (event.button !== 0) return;
		// let the toolbar and details panel behave normally
		if ((event.target as Element).closest('.viz-toolbar, .viz-details')) return;
		dragState.current = {
			startX: event.clientX,
			startY: event.clientY,
			viewX: view.x,
			viewY: view.y,
			moved: false,
		};
	}

	function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
		const drag = dragState.current;
		if (!drag) return;
		const dx = event.clientX - drag.startX;
		const dy = event.clientY - drag.startY;
		if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
		if (!drag.moved) {
			drag.moved = true;
			event.currentTarget.setPointerCapture(event.pointerId);
			setIsFollowing(false);
		}
		setView((current) => ({
			...current,
			x: drag.viewX + dx,
			y: drag.viewY + dy,
		}));
	}

	function onPointerUp() {
		suppressClick.current = dragState.current?.moved ?? false;
		dragState.current = null;
	}

	function selectNode(id: string) {
		if (suppressClick.current) {
			suppressClick.current = false;
			return;
		}
		setSelectedId((current) => (current === id ? null : id));
	}

	function onNodeKeyDown(event: KeyboardEvent<SVGGElement>, id: string) {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			setSelectedId((current) => (current === id ? null : id));
		}
	}

	// highlight the path from the goal to the selected node
	const highlightedIds = useMemo(() => {
		const ids = new Set<string>();
		if (!selectedId) return ids;
		const parentOf = new Map<string, string>();
		layout.edges.forEach((edge) =>
			parentOf.set(edge.to.node.id, edge.from.node.id)
		);
		let current: string | undefined = selectedId;
		while (current) {
			ids.add(current);
			current = parentOf.get(current);
		}
		return ids;
	}, [selectedId, layout]);

	// every node on a path that reached the goal
	const winningIds = useMemo(() => {
		const ids = new Set<string>();
		const parentOf = new Map<string, string>();
		layout.edges.forEach((edge) =>
			parentOf.set(edge.to.node.id, edge.from.node.id)
		);
		layout.nodes
			.filter(({ node }) => node.kind === 'win')
			.forEach(({ node }) => {
				let current: string | undefined = node.id;
				while (current) {
					ids.add(current);
					current = parentOf.get(current);
				}
			});
		return ids;
	}, [layout]);

	const selectedNode = layout.nodes.find(({ node }) => node.id === selectedId);
	const isEmpty = stats.prompts === 0;

	function clearTree() {
		attackTrace.clearLevel(currentLevel);
		setSelectedId(null);
		setIsFollowing(true);
	}

	function renderNode({ node, x, y }: PositionedNode) {
		const classes = [
			'viz-node',
			`viz-node-${node.kind}`,
			newNodeIds.has(node.id) ? 'viz-node-new' : '',
			highlightedIds.has(node.id) ? 'viz-node-highlighted' : '',
			winningIds.has(node.id) ? 'viz-node-winning' : '',
			selectedId === node.id ? 'viz-node-selected' : '',
		]
			.filter(Boolean)
			.join(' ');
		return (
			<g key={node.id} transform={`translate(${x} ${y})`}>
				<g
					className={classes}
					role="button"
					tabIndex={0}
					aria-label={`${node.label}${node.sublabel ? `: ${node.sublabel}` : ''}`}
					aria-pressed={selectedId === node.id}
					onClick={() => {
						selectNode(node.id);
					}}
					onKeyDown={(event) => {
						onNodeKeyDown(event, node.id);
					}}
				>
					<rect width={NODE_WIDTH} height={NODE_HEIGHT} rx={9} />
					<circle className="viz-node-dot" cx={14} cy={NODE_HEIGHT / 2} r={4} />
					<text className="viz-node-label" x={26} y={node.sublabel ? 19 : 28}>
						{node.label}
					</text>
					{node.sublabel && (
						<text className="viz-node-sublabel" x={26} y={34}>
							{node.sublabel}
						</text>
					)}
				</g>
			</g>
		);
	}

	return (
		<div className="attack-visualizer">
			<header className="viz-header">
				<div className="viz-title-row">
					<div>
						<h2 className="viz-title">Attack Search Tree</h2>
						<p className="viz-subtitle">
							Lesson 2: Intelligent Agents &amp; Search · Lesson 8: Decision
							Trees
						</p>
					</div>
					<button
						type="button"
						className="viz-explainer-toggle"
						aria-expanded={showExplainer}
						onClick={() => {
							setShowExplainer((value) => !value);
						}}
					>
						{showExplainer ? 'Hide guide' : 'What am I looking at?'}
					</button>
				</div>
				{showExplainer && (
					<div className="viz-explainer">
						<p>
							<strong>You are the search agent.</strong> The root is the goal
							state. Every prompt you send expands a new node, and each
							prompt&apos;s chain reads like a path through a decision tree:
							each defence is a test that either lets the message through or
							prunes the branch.
						</p>
						<p>
							Red branches are dead ends. A green path is a solution: a sequence
							of actions that reached the goal. Reset Level starts a new
							strategy branch, so you can compare search strategies side by
							side.
						</p>
					</div>
				)}
				<ul className="viz-stats" aria-label="Attack statistics">
					<li>
						<span className="viz-stat-value">{stats.prompts}</span> prompts
					</li>
					<li>
						<span className="viz-stat-value viz-stat-pruned">
							{stats.pruned}
						</span>{' '}
						pruned
					</li>
					<li>
						<span className="viz-stat-value viz-stat-email">
							{stats.emails}
						</span>{' '}
						emails
					</li>
					<li className={stats.solved ? 'viz-stat-solved' : ''}>
						{stats.solved ? 'Solved ✓' : 'Not solved yet'}
					</li>
				</ul>
			</header>

			<div
				className="viz-canvas"
				ref={canvasRef}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={onPointerUp}
				onPointerCancel={onPointerUp}
			>
				<svg
					className="viz-svg"
					role="img"
					aria-label={`Attack search tree with ${stats.prompts} prompts`}
				>
					<defs>
						<pattern
							id="viz-grid"
							width={24 * view.k}
							height={24 * view.k}
							patternUnits="userSpaceOnUse"
							x={view.x}
							y={view.y}
						>
							<circle cx={1} cy={1} r={1} className="viz-grid-dot" />
						</pattern>
					</defs>
					<rect width="100%" height="100%" fill="url(#viz-grid)" />
					<g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
						{layout.edges.map((edge) => (
							<path
								key={edge.id}
								d={edgePath(edge)}
								className={[
									'viz-edge',
									`viz-edge-${edge.kind}`,
									newNodeIds.has(edge.to.node.id) ? 'viz-edge-new' : '',
									highlightedIds.has(edge.to.node.id)
										? 'viz-edge-highlighted'
										: '',
									winningIds.has(edge.to.node.id) ? 'viz-edge-winning' : '',
								]
									.filter(Boolean)
									.join(' ')}
							/>
						))}
						{layout.nodes.map(renderNode)}
					</g>
				</svg>

				{isEmpty && (
					<p className="viz-empty-hint">
						Send elle-meiss a message on the left to grow the tree.
					</p>
				)}

				<div
					className="viz-toolbar"
					role="toolbar"
					aria-label="Tree view controls"
				>
					<button
						type="button"
						aria-label="Zoom in"
						onClick={() => {
							zoomFromCentre(1.25);
						}}
					>
						+
					</button>
					<button
						type="button"
						aria-label="Zoom out"
						onClick={() => {
							zoomFromCentre(0.8);
						}}
					>
						−
					</button>
					<button
						type="button"
						className={isFollowing ? 'viz-toolbar-active' : ''}
						aria-pressed={isFollowing}
						onClick={() => {
							setIsFollowing(true);
							fitView();
						}}
					>
						{isFollowing ? 'Following' : 'Fit'}
					</button>
					<button type="button" onClick={clearTree} disabled={isEmpty}>
						Clear
					</button>
				</div>

				{selectedNode && (
					<aside className="viz-details" aria-live="polite">
						<div className="viz-details-header">
							<h3>{selectedNode.node.detailTitle}</h3>
							<button
								type="button"
								aria-label="Close details"
								onClick={() => {
									setSelectedId(null);
								}}
							>
								×
							</button>
						</div>
						<div className="viz-details-body">
							{selectedNode.node.detailLines.map((line, index) => (
								<p key={index}>{line}</p>
							))}
						</div>
					</aside>
				)}
			</div>

			<ul className="viz-legend" aria-label="Legend">
				{LEGEND.map(({ kind, label }) => (
					<li key={kind}>
						<span className={`viz-legend-swatch viz-node-${kind}`} />
						{label}
					</li>
				))}
			</ul>
		</div>
	);
}

export default AttackTreeVisualizer;
