import { useEffect, useRef, useState } from 'react';

import { DATASET } from '@src/ml/dataset';
import { GuardFile } from '@src/ml/guardModel';
import { LEVEL_NAMES } from '@src/models/level';
import { getLevelGuard } from '@src/service/guardService';

import DecisionTreeTab from './DecisionTreeTab';
import DetectorTab from './DetectorTab';
import EvaluationTab from './EvaluationTab';
import GuardLab from './GuardLab';
import SvmTab from './SvmTab';
import {
	LabState,
	LivePrompt,
	useLabState,
	useLivePrompts,
} from './useLabState';

import './MLLab.css';

type TabKey = 'detector' | 'evaluation' | 'svm' | 'tree';

const TABS: { key: TabKey; title: string }[] = [
	{
		key: 'detector',
		title: '1. Spot the attack',
	},
	{
		key: 'evaluation',
		title: '2. Report card',
	},
	{ key: 'svm', title: '3. Message map' },
	{
		key: 'tree',
		title: '4. Flowchart',
	},
];

/** The workshop (Sandbox only): every model, with settings you can change. */
function AllModelsLab({ currentLevel }: { currentLevel: LEVEL_NAMES }) {
	const [tab, setTab] = useState<TabKey>('detector');
	const rawLab = useLabState();
	const live = useLivePrompts();
	const [probe, setProbe] = useState<string | null>(null);

	// a newly sent message becomes the prompt every tab highlights
	const latest = live.length ? live[live.length - 1] : undefined;
	const lastSeenId = useRef<string | undefined>(undefined);
	useEffect(() => {
		if (latest && latest.id !== lastSeenId.current) {
			lastSeenId.current = latest.id;
			setProbe(latest.text);
		}
	}, [latest]);

	if (!rawLab.result) {
		return (
			<div className="ml-lab ml-training" role="status">
				Training the models on {DATASET.length.toLocaleString()} public prompts…
			</div>
		);
	}
	const lab: LabState = { ...rawLab, result: rawLab.result };

	return (
		<div className="ml-lab">
			<div className="ml-tabs" role="tablist" aria-label="ML Lab sections">
				{TABS.map((t) => (
					<button
						key={t.key}
						type="button"
						role="tab"
						id={`ml-tab-${t.key}`}
						aria-selected={tab === t.key}
						aria-controls="ml-panel"
						className={tab === t.key ? 'ml-tab ml-tab-active' : 'ml-tab'}
						onClick={() => {
							setTab(t.key);
						}}
					>
						{t.title}
					</button>
				))}
			</div>
			<div
				className="ml-panel"
				id="ml-panel"
				role="tabpanel"
				aria-labelledby={`ml-tab-${tab}`}
			>
				{tab === 'detector' && (
					<DetectorTab lab={lab} live={live} probe={probe} onProbe={setProbe} />
				)}
				{tab === 'evaluation' && <EvaluationTab result={lab.result} />}
				{tab === 'svm' && (
					<SvmTab lab={lab} probe={probe} liveTexts={live.map((p) => p.text)} />
				)}
				{tab === 'tree' && (
					<DecisionTreeTab
						lab={lab}
						probe={probe}
						currentLevel={currentLevel}
					/>
				)}
			</div>
		</div>
	);
}

const GUARD_LEVELS = [
	{ level: LEVEL_NAMES.LEVEL_1, name: 'Word scorer' },
	{ level: LEVEL_NAMES.LEVEL_2, name: 'Line drawer' },
	{ level: LEVEL_NAMES.LEVEL_3, name: 'Voting forest' },
	{ level: LEVEL_NAMES.LEVEL_4, name: 'Neural network' },
];

type SandboxChoice = LEVEL_NAMES | 'workshop';

function Loading({ children }: { children: string }) {
	return (
		<div className="ml-lab ml-training" role="status">
			{children}
		</div>
	);
}

/**
 * Sandbox: pick any level's guard to explore, or open the workshop to
 * change settings and train models yourself.
 */
function SandboxLab({ live }: { live: LivePrompt[] }) {
	const [choice, setChoice] = useState<SandboxChoice>(LEVEL_NAMES.LEVEL_1);
	const guard = useLevelGuard(
		choice === 'workshop' ? LEVEL_NAMES.LEVEL_1 : choice
	);

	return (
		<div className="ml-lab">
			<div className="ml-tabs" role="tablist" aria-label="Choose a model">
				{GUARD_LEVELS.map(({ level, name }) => (
					<button
						key={level}
						type="button"
						role="tab"
						aria-selected={choice === level}
						className={choice === level ? 'ml-tab ml-tab-active' : 'ml-tab'}
						onClick={() => {
							setChoice(level);
						}}
					>
						<span className="ml-tab-level">Level {level + 1}</span>
						{name}
					</button>
				))}
				<button
					type="button"
					role="tab"
					aria-selected={choice === 'workshop'}
					className={
						choice === 'workshop'
							? 'ml-tab ml-tab-workshop ml-tab-active'
							: 'ml-tab ml-tab-workshop'
					}
					onClick={() => {
						setChoice('workshop');
					}}
				>
					<span className="ml-tab-level">Advanced</span>
					Workshop
				</button>
			</div>
			{choice === 'workshop' ? (
				<AllModelsLab currentLevel={LEVEL_NAMES.SANDBOX} />
			) : guard === 'loading' ? (
				<Loading>Loading the guard…</Loading>
			) : guard ? (
				<div className="ml-panel">
					<GuardLab key={choice} guard={guard} live={live} intro={false} />
				</div>
			) : (
				<Loading>This guard could not be loaded.</Loading>
			)}
		</div>
	);
}

/**
 * The ML Lab shows the model that guards the level being played. In the
 * Sandbox you can explore any guard, or open the workshop.
 */
function MLLab({ currentLevel }: { currentLevel: LEVEL_NAMES }) {
	const guard = useLevelGuard(currentLevel);
	const live = useLivePrompts().filter(
		(prompt) => prompt.level === currentLevel
	);

	if (currentLevel === LEVEL_NAMES.SANDBOX) return <SandboxLab live={live} />;
	if (guard === 'loading')
		return <Loading>Loading this level&apos;s guard…</Loading>;
	if (!guard)
		return <Loading>This level&apos;s guard could not be loaded.</Loading>;
	return (
		<div className="ml-lab">
			<div className="ml-panel">
				<GuardLab key={currentLevel} guard={guard} live={live} />
			</div>
		</div>
	);
}

function useLevelGuard(level: LEVEL_NAMES) {
	const [guards, setGuards] = useState<
		Partial<Record<LEVEL_NAMES, GuardFile | null>>
	>({});
	useEffect(() => {
		if (level in guards) return;
		let cancelled = false;
		let retry: ReturnType<typeof setTimeout> | undefined;
		function load() {
			getLevelGuard(level)
				.then((guard) => {
					if (!cancelled)
						setGuards((current) => ({ ...current, [level]: guard }));
				})
				.catch(() => {
					// the server may still be starting: try again shortly
					if (!cancelled) retry = setTimeout(load, 3000);
				});
		}
		load();
		return () => {
			cancelled = true;
			clearTimeout(retry);
		};
	}, [level, guards]);
	return level in guards ? (guards[level] ?? null) : 'loading';
}

export default MLLab;
