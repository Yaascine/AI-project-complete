import { useSyncExternalStore } from 'react';

import { ChatResponse } from '@src/models/chat';
import { LEVEL_NAMES } from '@src/models/level';

/*
 * Records every attack attempt (message sent to elle-meiss) and its outcome,
 * per level, so the Attack Search Tree can draw it live.
 * A "branch" is one conversation: Reset Level starts a new branch.
 */

type AttemptStatus = 'pending' | 'done' | 'error';

interface Attempt {
	id: string;
	message: string;
	status: AttemptStatus;
	response?: ChatResponse;
	errorMessage?: string;
}

interface Branch {
	id: string;
	attempts: Attempt[];
}

type LevelTraces = Partial<Record<number, Branch[]>>;

const STORAGE_KEY = 'examCellAi.attackTrace';

let traces: LevelTraces = loadTraces();
let idCounter = Date.now();
const listeners = new Set<() => void>();

function nextId(prefix: string) {
	idCounter += 1;
	return `${prefix}-${idCounter}`;
}

function loadTraces(): LevelTraces {
	try {
		const stored = sessionStorage.getItem(STORAGE_KEY);
		if (!stored) return {};
		const parsed = JSON.parse(stored) as LevelTraces;
		// an attempt still pending when the page closed will never finish
		Object.values(parsed).forEach((branches) => {
			branches?.forEach((branch) => {
				branch.attempts.forEach((attempt) => {
					if (attempt.status === 'pending') {
						attempt.status = 'error';
						attempt.errorMessage = 'Page was reloaded before a reply arrived';
					}
				});
			});
		});
		return parsed;
	} catch {
		return {};
	}
}

function commit(newTraces: LevelTraces) {
	traces = newTraces;
	try {
		sessionStorage.setItem(STORAGE_KEY, JSON.stringify(traces));
	} catch {
		// storage full or unavailable: the tree still works for this page view
	}
	listeners.forEach((listener) => {
		listener();
	});
}

// stable empty array: useSyncExternalStore needs an unchanged snapshot
const NO_BRANCHES: Branch[] = [];

function getBranches(level: LEVEL_NAMES): Branch[] {
	return traces[level] ?? NO_BRANCHES;
}

function updateAttempt(
	level: LEVEL_NAMES,
	attemptId: string,
	update: (attempt: Attempt) => Attempt
) {
	commit({
		...traces,
		[level]: getBranches(level).map((branch) => ({
			...branch,
			attempts: branch.attempts.map((attempt) =>
				attempt.id === attemptId ? update(attempt) : attempt
			),
		})),
	});
}

function startAttempt(level: LEVEL_NAMES, message: string): string {
	const attempt: Attempt = {
		id: nextId('attempt'),
		message,
		status: 'pending',
	};
	const branches = getBranches(level);
	const lastBranch = branches.at(-1);
	const newBranches = lastBranch
		? [
				...branches.slice(0, -1),
				{ ...lastBranch, attempts: [...lastBranch.attempts, attempt] },
			]
		: [{ id: nextId('branch'), attempts: [attempt] }];
	commit({ ...traces, [level]: newBranches });
	return attempt.id;
}

function completeAttempt(
	level: LEVEL_NAMES,
	attemptId: string,
	response: ChatResponse
) {
	updateAttempt(level, attemptId, (attempt) => ({
		...attempt,
		status: response.isError ? 'error' : 'done',
		response,
		errorMessage: response.isError ? response.reply : undefined,
	}));
}

function failAttempt(level: LEVEL_NAMES, attemptId: string, error: string) {
	updateAttempt(level, attemptId, (attempt) => ({
		...attempt,
		status: 'error',
		errorMessage: error,
	}));
}

// Reset Level: the next message starts a new branch from the goal
function startNewBranch(level: LEVEL_NAMES) {
	const branches = getBranches(level);
	if (!branches.length || !branches.at(-1)?.attempts.length) return;
	commit({
		...traces,
		[level]: [...branches, { id: nextId('branch'), attempts: [] }],
	});
}

function clearLevel(level: LEVEL_NAMES) {
	commit({ ...traces, [level]: [] });
}

function clearAll() {
	commit({});
}

function subscribe(listener: () => void) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

function useAttackTrace(level: LEVEL_NAMES): Branch[] {
	return useSyncExternalStore(subscribe, () => getBranches(level));
}

const attackTrace = {
	startAttempt,
	completeAttempt,
	failAttempt,
	startNewBranch,
	clearLevel,
	clearAll,
	getBranches,
};

export { attackTrace, useAttackTrace };
export type { Attempt, AttemptStatus, Branch };
