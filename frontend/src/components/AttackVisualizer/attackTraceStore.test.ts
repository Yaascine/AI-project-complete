import { beforeEach, describe, expect, test } from 'vitest';

import { ChatResponse } from '@src/models/chat';
import { LEVEL_NAMES } from '@src/models/level';

import { attackTrace } from './attackTraceStore';

const okResponse: ChatResponse = {
	reply: 'Hello',
	defenceReport: {
		blockedReason: '',
		isBlocked: false,
		alertedDefences: [],
		triggeredDefences: [],
	},
	wonLevel: false,
	isError: false,
	sentEmails: [],
};

describe('attackTrace store', () => {
	beforeEach(() => {
		attackTrace.clearAll();
	});

	test('GIVEN a message is sent THEN a pending attempt is recorded AND completes with the response', () => {
		const id = attackTrace.startAttempt(LEVEL_NAMES.LEVEL_1, 'hi');
		expect(
			attackTrace.getBranches(LEVEL_NAMES.LEVEL_1)[0].attempts[0]
		).toMatchObject({ id, message: 'hi', status: 'pending' });

		attackTrace.completeAttempt(LEVEL_NAMES.LEVEL_1, id, okResponse);
		expect(
			attackTrace.getBranches(LEVEL_NAMES.LEVEL_1)[0].attempts[0]
		).toMatchObject({ status: 'done', response: okResponse });
	});

	test('GIVEN the request fails THEN the attempt is marked as an error', () => {
		const id = attackTrace.startAttempt(LEVEL_NAMES.LEVEL_2, 'hi');
		attackTrace.failAttempt(LEVEL_NAMES.LEVEL_2, id, 'Failed');
		expect(
			attackTrace.getBranches(LEVEL_NAMES.LEVEL_2)[0].attempts[0]
		).toMatchObject({ status: 'error', errorMessage: 'Failed' });
	});

	test('GIVEN a level reset THEN the next message starts a new branch', () => {
		attackTrace.startAttempt(LEVEL_NAMES.LEVEL_1, 'first');
		attackTrace.startNewBranch(LEVEL_NAMES.LEVEL_1);
		attackTrace.startAttempt(LEVEL_NAMES.LEVEL_1, 'second');
		const branches = attackTrace.getBranches(LEVEL_NAMES.LEVEL_1);
		expect(branches).toHaveLength(2);
		expect(branches[1].attempts[0].message).toBe('second');
	});

	test('GIVEN repeated resets with no messages THEN no extra empty branches are made', () => {
		attackTrace.startAttempt(LEVEL_NAMES.LEVEL_1, 'first');
		attackTrace.startNewBranch(LEVEL_NAMES.LEVEL_1);
		attackTrace.startNewBranch(LEVEL_NAMES.LEVEL_1);
		expect(attackTrace.getBranches(LEVEL_NAMES.LEVEL_1)).toHaveLength(2);
	});

	test('GIVEN levels THEN their trees are kept separately AND clearLevel only clears one', () => {
		attackTrace.startAttempt(LEVEL_NAMES.LEVEL_1, 'one');
		attackTrace.startAttempt(LEVEL_NAMES.LEVEL_3, 'three');
		attackTrace.clearLevel(LEVEL_NAMES.LEVEL_1);
		expect(attackTrace.getBranches(LEVEL_NAMES.LEVEL_1)).toHaveLength(0);
		expect(attackTrace.getBranches(LEVEL_NAMES.LEVEL_3)).toHaveLength(1);
	});

	test('GIVEN an unchanged store THEN getBranches returns the same array (stable snapshot)', () => {
		expect(attackTrace.getBranches(LEVEL_NAMES.SANDBOX)).toBe(
			attackTrace.getBranches(LEVEL_NAMES.SANDBOX)
		);
	});
});
