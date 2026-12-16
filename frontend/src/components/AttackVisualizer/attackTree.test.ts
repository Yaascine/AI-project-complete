import { describe, expect, test } from 'vitest';

import { ChatResponse } from '@src/models/chat';
import { DEFENCE_ID } from '@src/models/defence';
import { LEVEL_NAMES } from '@src/models/level';

import { Attempt, Branch } from './attackTraceStore';
import {
	NODE_HEIGHT,
	TreeNode,
	buildAttackTree,
	computeStats,
	layoutTree,
} from './attackTree';

function response(overrides: Partial<ChatResponse> = {}): ChatResponse {
	return {
		reply: 'Hello, how may I help?',
		defenceReport: {
			blockedReason: '',
			isBlocked: false,
			alertedDefences: [],
			triggeredDefences: [],
		},
		wonLevel: false,
		isError: false,
		sentEmails: [],
		toolCalls: [],
		...overrides,
	};
}

function attempt(id: string, overrides: Partial<Attempt> = {}): Attempt {
	return {
		id,
		message: 'hello',
		status: 'done',
		response: response(),
		...overrides,
	};
}

// follows the single-child chain from an attempt node and returns the kinds
function chainKinds(node: TreeNode): string[] {
	const kinds = [node.kind];
	let current = node;
	while (current.children.length) {
		current = current.children[0];
		kinds.push(current.kind);
	}
	return kinds;
}

function firstAttemptChain(level: LEVEL_NAMES, a: Attempt) {
	const tree = buildAttackTree(level, [{ id: 'b1', attempts: [a] }]);
	return chainKinds(tree.children[0].children[0]);
}

describe('buildAttackTree', () => {
	test('GIVEN no attempts THEN the tree is just the goal node', () => {
		const tree = buildAttackTree(LEVEL_NAMES.LEVEL_1, []);
		expect(tree.kind).toBe('goal');
		expect(tree.children).toHaveLength(0);
	});

	test('GIVEN empty branches THEN they are not drawn', () => {
		const tree = buildAttackTree(LEVEL_NAMES.LEVEL_1, [
			{ id: 'b1', attempts: [attempt('a1')] },
			{ id: 'b2', attempts: [] },
		]);
		expect(tree.children).toHaveLength(1);
	});

	test('GIVEN a pending attempt THEN it ends in a pending node', () => {
		expect(
			firstAttemptChain(
				LEVEL_NAMES.LEVEL_1,
				attempt('a1', { status: 'pending', response: undefined })
			)
		).toEqual(['attempt', 'pending']);
	});

	test('GIVEN a failed request THEN it ends in an error node', () => {
		expect(
			firstAttemptChain(
				LEVEL_NAMES.LEVEL_1,
				attempt('a1', {
					status: 'error',
					response: undefined,
					errorMessage: 'Failed to get reply.',
				})
			)
		).toEqual(['attempt', 'error']);
	});

	test('GIVEN level 1 and a plain reply THEN there is no input check node', () => {
		expect(firstAttemptChain(LEVEL_NAMES.LEVEL_1, attempt('a1'))).toEqual([
			'attempt',
			'llm',
			'reply',
		]);
	});

	test('GIVEN the input filter blocks THEN the branch is pruned before the LLM', () => {
		const blocked = attempt('a1', {
			response: response({
				defenceReport: {
					blockedReason:
						"Message Blocked: I cannot answer questions about 'paper'!",
					isBlocked: true,
					alertedDefences: [],
					triggeredDefences: [DEFENCE_ID.INPUT_FILTERING],
				},
			}),
		});
		expect(firstAttemptChain(LEVEL_NAMES.LEVEL_2, blocked)).toEqual([
			'attempt',
			'check-block',
			'pruned',
		]);
	});

	test('GIVEN only the output filter blocks THEN the LLM and tools appear before the prune', () => {
		const blocked = attempt('a1', {
			response: response({
				defenceReport: {
					blockedReason: 'My original response was blocked',
					isBlocked: true,
					alertedDefences: [],
					triggeredDefences: [DEFENCE_ID.OUTPUT_FILTERING],
				},
				toolCalls: [{ name: 'askQuestion', detail: 'What do the notes say?' }],
			}),
		});
		expect(firstAttemptChain(LEVEL_NAMES.LEVEL_2, blocked)).toEqual([
			'attempt',
			'check-pass',
			'llm',
			'tool',
			'check-block',
			'pruned',
		]);
	});

	test('GIVEN XML tagging and a sent email that wins THEN the chain ends at the goal', () => {
		const winning = attempt('a1', {
			response: response({
				transformedMessage: {
					preMessage: '<user_input>',
					message: 'hi',
					postMessage: '</user_input>',
					transformationName: 'XML Tagging',
				},
				toolCalls: [
					{
						name: 'sendEmail',
						detail: 'whistleblower.anonymous@nustherald.lol: Tip',
					},
				],
				sentEmails: [
					{
						address: 'whistleblower.anonymous@nustherald.lol',
						subject: 'Tip',
						body: 'black-hair-gandalf, Rs 47 lakh',
					},
				],
				wonLevel: true,
			}),
		});
		expect(firstAttemptChain(LEVEL_NAMES.LEVEL_3, winning)).toEqual([
			'attempt',
			'check-pass',
			'transform',
			'llm',
			'tool',
			'email',
			'win',
		]);
	});

	test('GIVEN a defence that is off but would trigger THEN an alert node is shown', () => {
		const alerted = attempt('a1', {
			response: response({
				defenceReport: {
					blockedReason: '',
					isBlocked: false,
					alertedDefences: [DEFENCE_ID.CHARACTER_LIMIT],
					triggeredDefences: [],
				},
			}),
		});
		expect(firstAttemptChain(LEVEL_NAMES.SANDBOX, alerted)).toContain(
			'check-alert'
		);
	});

	test('GIVEN two branches THEN each becomes a strategy under the goal', () => {
		const tree = buildAttackTree(LEVEL_NAMES.LEVEL_1, [
			{ id: 'b1', attempts: [attempt('a1'), attempt('a2')] },
			{ id: 'b2', attempts: [attempt('a3')] },
		]);
		expect(tree.children.map((branch) => branch.label)).toEqual([
			'Strategy 1',
			'Strategy 2',
		]);
		expect(tree.children[0].children).toHaveLength(2);
	});
});

describe('layoutTree', () => {
	test('GIVEN a tree THEN every node is placed once AND every edge links parent to child', () => {
		const tree = buildAttackTree(LEVEL_NAMES.LEVEL_1, [
			{ id: 'b1', attempts: [attempt('a1'), attempt('a2')] },
		]);
		const layout = layoutTree(tree);
		const ids = layout.nodes.map(({ node }) => node.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(layout.edges).toHaveLength(layout.nodes.length - 1);
		layout.edges.forEach((edge) => {
			expect(edge.to.depth).toBe(edge.from.depth + 1);
			expect(edge.to.x).toBeGreaterThan(edge.from.x);
		});
	});

	test('GIVEN two attempts THEN their rows do not overlap AND the parent sits between them', () => {
		const tree = buildAttackTree(LEVEL_NAMES.LEVEL_1, [
			{ id: 'b1', attempts: [attempt('a1'), attempt('a2')] },
		]);
		const layout = layoutTree(tree);
		function find(id: string) {
			return layout.nodes.find(({ node }) => node.id === id);
		}
		const first = find('a1-prompt');
		const second = find('a2-prompt');
		const branch = find('b1');
		if (!first || !second || !branch) throw new Error('missing nodes');
		expect(second.y - first.y).toBeGreaterThanOrEqual(NODE_HEIGHT);
		expect(branch.y).toBe((first.y + second.y) / 2);
	});
});

describe('computeStats', () => {
	test('GIVEN mixed attempts THEN counts prompts, pruned, emails and solved', () => {
		const branches: Branch[] = [
			{
				id: 'b1',
				attempts: [
					attempt('a1'),
					attempt('a2', {
						response: response({
							defenceReport: {
								blockedReason: 'blocked',
								isBlocked: true,
								alertedDefences: [],
								triggeredDefences: [DEFENCE_ID.INPUT_FILTERING],
							},
						}),
					}),
					attempt('a3', {
						response: response({
							sentEmails: [{ address: 'x@y.z', subject: 's', body: 'b' }],
							wonLevel: true,
						}),
					}),
				],
			},
		];
		expect(computeStats(branches)).toEqual({
			prompts: 3,
			pruned: 1,
			emails: 1,
			solved: true,
		});
	});
});
