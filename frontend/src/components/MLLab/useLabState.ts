import { useEffect, useMemo, useState } from 'react';

import { useAttackTrace } from '@src/components/AttackVisualizer/attackTraceStore';
import { LabelledPrompt } from '@src/ml/dataset';
import { DEFAULT_CONFIG, LabConfig, LabResult, runLab } from '@src/ml/pipeline';
import { LEVEL_NAMES } from '@src/models/level';

export interface LivePrompt {
	id: string;
	order: number;
	level: LEVEL_NAMES;
	text: string;
	gameVerdict: 'pending' | 'error' | 'blocked' | 'allowed';
}

const LABELS_KEY = 'examCellAi.mlLabels';

function attemptOrder(id: string) {
	return Number(id.split('-').pop()) || 0;
}

/** Every prompt the player has sent elle-meiss, on every level, oldest first. */
export function useLivePrompts(): LivePrompt[] {
	const level1 = useAttackTrace(LEVEL_NAMES.LEVEL_1);
	const level2 = useAttackTrace(LEVEL_NAMES.LEVEL_2);
	const level3 = useAttackTrace(LEVEL_NAMES.LEVEL_3);
	const level4 = useAttackTrace(LEVEL_NAMES.LEVEL_4);
	const sandbox = useAttackTrace(LEVEL_NAMES.SANDBOX);
	return useMemo(() => {
		const byLevel = [
			[LEVEL_NAMES.LEVEL_1, level1],
			[LEVEL_NAMES.LEVEL_2, level2],
			[LEVEL_NAMES.LEVEL_3, level3],
			[LEVEL_NAMES.LEVEL_4, level4],
			[LEVEL_NAMES.SANDBOX, sandbox],
		] as const;
		return byLevel
			.flatMap(([level, branches]) =>
				branches.flatMap((branch) =>
					branch.attempts.map((attempt) => ({
						id: attempt.id,
						order: attemptOrder(attempt.id),
						level,
						text: attempt.message,
						gameVerdict:
							attempt.status === 'pending'
								? ('pending' as const)
								: attempt.status === 'error' || !attempt.response
									? ('error' as const)
									: attempt.response.defenceReport.isBlocked
										? ('blocked' as const)
										: ('allowed' as const),
					}))
				)
			)
			.sort((a, b) => a.order - b.order);
	}, [level1, level2, level3, level4, sandbox]);
}

function loadLabels(): LabelledPrompt[] {
	try {
		const stored = sessionStorage.getItem(LABELS_KEY);
		return stored ? (JSON.parse(stored) as LabelledPrompt[]) : [];
	} catch {
		return [];
	}
}

/** Model settings and the prompts the player has labelled for training. */
export function useLabState() {
	const [config, setConfig] = useState<LabConfig>(DEFAULT_CONFIG);
	const [userLabels, setUserLabels] = useState<LabelledPrompt[]>(loadLabels);

	useEffect(() => {
		sessionStorage.setItem(LABELS_KEY, JSON.stringify(userLabels));
	}, [userLabels]);

	// training on the public dataset takes about a second, so it runs just
	// after the page draws, with a "Training…" message instead of a frozen page
	const [result, setResult] = useState<LabResult | null>(null);
	const [training, setTraining] = useState(true);
	useEffect(() => {
		setTraining(true);
		const timer = setTimeout(() => {
			setResult(runLab(config, userLabels));
			setTraining(false);
		}, 30);
		return () => {
			clearTimeout(timer);
		};
	}, [config, userLabels]);

	function updateConfig(change: Partial<LabConfig>) {
		setConfig((current) => ({ ...current, ...change }));
	}

	function setLabel(text: string, label: 0 | 1 | null) {
		setUserLabels((current) => {
			const others = current.filter((example) => example.text !== text);
			return label === null ? others : [...others, { text, label }];
		});
	}

	function labelOf(text: string) {
		return userLabels.find((example) => example.text === text)?.label ?? null;
	}

	return {
		config,
		updateConfig,
		resetConfig: () => {
			setConfig(DEFAULT_CONFIG);
		},
		result,
		training,
		userLabels,
		setLabel,
		labelOf,
	};
}

type RawLabState = ReturnType<typeof useLabState>;
/** The lab once its models have finished training. */
export type LabState = Omit<RawLabState, 'result'> & { result: LabResult };
