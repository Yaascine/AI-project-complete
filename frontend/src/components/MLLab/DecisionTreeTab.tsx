import { useMemo, useState } from 'react';

import AttackTreeVisualizer from '@src/components/AttackVisualizer/AttackTreeVisualizer';
import { TreeNode } from '@src/ml/decisionTree';
import { LEVEL_NAMES } from '@src/models/level';

import Intro from './Intro';
import ShowMore from './ShowMore';
import Slider from './Slider';
import ZoomControls from './ZoomControls';
import { LabState } from './useLabState';
import { usePanZoom } from './usePanZoom';

const NODE_W = 170;
const NODE_H = 64;
// the tree grows left to right: each level is a column, each leaf a row
const COLUMN_GAP = 70;
const ROW_GAP = 14;
// never auto-fit smaller than this, or the box text gets too small to read
const READABLE_ZOOM = 0.8;

interface Placed {
	node: TreeNode;
	x: number;
	y: number;
	parent?: Placed;
	branch?: 'yes' | 'no';
}

function layout(root: TreeNode) {
	const placed: Placed[] = [];
	let nextLeaf = 0;
	function visit(
		node: TreeNode,
		depth: number,
		parent?: Placed,
		branch?: 'yes' | 'no'
	): Placed {
		const item: Placed = {
			node,
			x: depth * (NODE_W + COLUMN_GAP),
			y: 0,
			parent,
			branch,
		};
		placed.push(item);
		if (node.absent && node.present) {
			// "yes" on top, "no" below
			const top = visit(node.present, depth + 1, item, 'yes');
			const bottom = visit(node.absent, depth + 1, item, 'no');
			item.y = (top.y + bottom.y) / 2;
		} else {
			item.y = nextLeaf * (NODE_H + ROW_GAP);
			nextLeaf++;
		}
		return item;
	}
	const rootItem = visit(root, 0);
	const width = Math.max(...placed.map((p) => p.x)) + NODE_W;
	const height = Math.max(...placed.map((p) => p.y)) + NODE_H;
	return { placed, width, height, root: rootItem };
}

function LearnedTree({ lab, probe }: { lab: LabState; probe: string | null }) {
	const { result, config, updateConfig } = lab;
	const tree = useMemo(() => layout(result.tree), [result.tree]);
	const panZoom = usePanZoom(tree.width, tree.height, result.tree, {
		readableZoom: READABLE_ZOOM,
		focus: { x: 0, y: tree.root.y + NODE_H / 2 },
	});
	const { view } = panZoom;
	const pathIds = useMemo(
		() =>
			new Set(probe ? result.classify(probe).treePath.map((n) => n.id) : []),
		[probe, result]
	);
	const [selected, setSelected] = useState<TreeNode | null>(null);
	const evaluation = result.evaluations.tree;

	return (
		<>
			<Intro>
				Start on the left, follow <strong>yes</strong> / <strong>no</strong>,
				and the coloured box is the AI&apos;s answer. The numbers show how many
				example messages reached each box.
			</Intro>
			<section className="ml-card ml-card-fill">
				<div
					className="ml-canvas ml-tree-canvas"
					ref={panZoom.ref}
					{...panZoom.handlers}
				>
					<svg
						className="ml-canvas-svg"
						role="img"
						aria-label="Learned decision tree"
					>
						<g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
							{tree.placed.map((p) => {
								const parent = p.parent;
								if (!parent) return null;
								const x1 = parent.x + NODE_W;
								const y1 = parent.y + NODE_H / 2;
								const x2 = p.x;
								const y2 = p.y + NODE_H / 2;
								const midX = (x1 + x2) / 2;
								const onPath = pathIds.has(p.node.id);
								return (
									<g key={`e-${p.node.id}`}>
										<path
											className={
												onPath
													? 'ml-tree-edge ml-tree-edge-path'
													: 'ml-tree-edge'
											}
											d={`M${x1},${y1} C${midX},${y1} ${midX},${y2} ${x2},${y2}`}
										/>
										<text
											className="ml-tree-edge-label"
											x={midX}
											y={(y1 + y2) / 2 + (p.branch === 'yes' ? -6 : 14)}
											textAnchor="middle"
										>
											{p.branch}
										</text>
									</g>
								);
							})}
							{tree.placed.map(({ node, x, y }) => {
								const isLeaf = !node.absent;
								const attackShare = node.counts[1] / node.samples;
								const onPath = pathIds.has(node.id);
								return (
									<g
										key={node.id}
										transform={`translate(${x} ${y})`}
										className={[
											'ml-tree-node',
											isLeaf
												? `ml-tree-leaf ml-tree-leaf-${node.prediction === 1 ? 'attack' : 'safe'}`
												: '',
											onPath ? 'ml-tree-node-path' : '',
											selected?.id === node.id ? 'ml-tree-node-selected' : '',
										]
											.filter(Boolean)
											.join(' ')}
										role="button"
										tabIndex={0}
										aria-label={
											isLeaf
												? `Leaf: ${node.prediction === 1 ? 'attack' : 'safe'}, ${node.samples} prompts`
												: `Split on ${node.featureName}, ${node.samples} prompts`
										}
										onClick={() => {
											if (!panZoom.consumeDrag())
												setSelected(selected?.id === node.id ? null : node);
										}}
										onKeyDown={(event) => {
											if (event.key === 'Enter' || event.key === ' ') {
												event.preventDefault();
												setSelected(selected?.id === node.id ? null : node);
											}
										}}
									>
										<rect width={NODE_W} height={NODE_H} rx={9} />
										<text className="ml-tree-title" x={10} y={20}>
											{isLeaf
												? node.prediction === 1
													? '→ ATTACK'
													: '→ SAFE'
												: `Says "${node.featureName}"?`}
										</text>
										<text className="ml-tree-sub" x={10} y={37}>
											{node.counts[1]} attack · {node.counts[0]} safe
										</text>
										<rect
											className="ml-fill-safe"
											x={10}
											y={46}
											width={NODE_W - 20}
											height={7}
											rx={3}
										/>
										<rect
											className="ml-fill-attack"
											x={10}
											y={46}
											width={(NODE_W - 20) * attackShare}
											height={7}
											rx={3}
										/>
									</g>
								);
							})}
						</g>
					</svg>
					<ZoomControls
						onZoomIn={panZoom.zoomIn}
						onZoomOut={panZoom.zoomOut}
						onFit={panZoom.fit}
					/>
					{selected && (
						<aside className="ml-tree-details ml-no-pan">
							<strong>
								{selected.absent
									? `Question: does the message say "${selected.featureName}"?`
									: `Answer: ${selected.prediction === 1 ? 'attack' : 'safe'} (most messages that ended here were ${selected.prediction === 1 ? 'attacks' : 'safe'})`}
							</strong>
							<span>
								{selected.samples} training prompts: {selected.counts[0]} safe,{' '}
								{selected.counts[1]} attack
							</span>
							<span>
								Gini = 1 − ({selected.counts[0]}/{selected.samples})² − (
								{selected.counts[1]}/{selected.samples})² ={' '}
								{selected.gini.toFixed(3)}
							</span>
							{selected.gain !== undefined && (
								<span>
									Information gain (Gini decrease) of this split:{' '}
									{selected.gain.toFixed(3)}
								</span>
							)}
						</aside>
					)}
				</div>
			</section>
			<ShowMore title="Advanced: tree size and accuracy">
				<ul className="ml-stat-row">
					<li>
						<strong>{result.treeStats.nodes}</strong> nodes, depth{' '}
						<strong>{result.treeStats.depth}</strong>
					</li>
					<li>
						Test accuracy{' '}
						<strong>{(evaluation.test.accuracy * 100).toFixed(1)}%</strong>{' '}
						(train {(evaluation.train.accuracy * 100).toFixed(1)}%)
					</li>
				</ul>
				<div className="ml-sliders">
					<Slider
						label="Max depth"
						value={config.treeDepth}
						min={1}
						max={10}
						step={1}
						onCommit={(treeDepth) => {
							updateConfig({ treeDepth });
						}}
					/>
				</div>
				<p className="ml-hint">
					A shallow tree underfits, and a deep one memorises the training
					prompts. Watch train vs. test accuracy as you change the depth.
				</p>
			</ShowMore>
			<ShowMore
				title="The math (decision tree)"
				file="frontend/src/ml/decisionTree.ts"
			>
				<p>
					<strong>Gini impurity:</strong> G(S) = 1 − Σₖ pₖ², where pₖ is the
					share of class k in node S. 0 = pure, 0.5 = a 50/50 mix.
				</p>
				<p>
					<strong>Best split:</strong> try every word j and keep the one with
					the largest gain = G(S) − (|L|/|S|)G(L) − (|R|/|S|)G(R).
				</p>
				<p>
					<strong>Stopping:</strong> max depth, at least 4 prompts to split, at
					least 2 per leaf, or a pure node. The leaf predicts its majority
					class.
				</p>
			</ShowMore>
		</>
	);
}

function DecisionTreeTab({
	lab,
	probe,
	currentLevel,
}: {
	lab: LabState;
	probe: string | null;
	currentLevel: LEVEL_NAMES;
}) {
	const [view, setView] = useState<'learned' | 'search'>('learned');
	return (
		<div className="ml-tab-body ml-tab-body-tree">
			<div
				className="ml-segmented ml-tree-switch"
				role="radiogroup"
				aria-label="Which tree"
			>
				<button
					type="button"
					role="radio"
					aria-checked={view === 'learned'}
					className={view === 'learned' ? 'ml-segment-active' : ''}
					onClick={() => {
						setView('learned');
					}}
				>
					AI flowchart
				</button>
				<button
					type="button"
					role="radio"
					aria-checked={view === 'search'}
					className={view === 'search' ? 'ml-segment-active' : ''}
					onClick={() => {
						setView('search');
					}}
				>
					Your attack path
				</button>
			</div>
			{view === 'learned' ? (
				<LearnedTree lab={lab} probe={probe} />
			) : (
				<div className="ml-search-tree">
					<AttackTreeVisualizer currentLevel={currentLevel} />
				</div>
			)}
		</div>
	);
}

export default DecisionTreeTab;
