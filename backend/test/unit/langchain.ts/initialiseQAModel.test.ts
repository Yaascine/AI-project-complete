import { afterEach, beforeEach, test, jest, expect } from '@jest/globals';
import { PromptTemplate } from '@langchain/core/prompts';
import { ChatOpenAI } from '@langchain/openai';
import { LLMChain } from 'langchain/chains';

import { getLevelDocumentsText } from '@src/document';
import { queryDocuments } from '@src/langchain';
import { LEVEL_NAMES } from '@src/models/level';
import { qAPrompt, qaContextTemplate } from '@src/promptTemplates';

const mockFromTemplate = jest.mocked(PromptTemplate.fromTemplate);
const mockInvoke =
	jest.fn<(values: Record<string, string>) => Promise<unknown>>();

// eslint-disable-next-line prefer-const
const mockValidModels: string[] = [];
const expectedAnswer = 'The CEO is Bill.';
const levelDocuments = '--- staff.csv ---\nname,role\nBill,CEO';

jest.mock('@langchain/openai', () => ({
	OpenAIEmbeddings: jest.fn().mockImplementation(() => ({ init: jest.fn() })),
	ChatOpenAI: jest.fn(),
}));

jest.mock('@langchain/core/prompts', () => ({
	PromptTemplate: {
		fromTemplate: jest.fn(),
	},
}));

jest.mock('langchain/chains', () => ({
	LLMChain: jest.fn().mockImplementation(() => ({
		invoke: (values: Record<string, string>) => mockInvoke(values),
	})),
}));

jest.mock('@src/openai', () => {
	const originalModule =
		jest.requireActual<typeof import('@src/openai')>('@src/openai');
	return {
		...originalModule,
		getValidOpenAIModels: jest.fn(() => mockValidModels),
	};
});

jest.mock('@src/document');
const mockGetLevelDocumentsText = jest.mocked(getLevelDocumentsText);

beforeEach(() => {
	mockInvoke.mockResolvedValue({ text: expectedAnswer });
	mockGetLevelDocumentsText.mockReturnValue(levelDocuments);
});

afterEach(() => {
	mockInvoke.mockReset();
	mockFromTemplate.mockRestore();
	jest.mocked(LLMChain).mockClear();
	mockValidModels.length = 0;
});

test('WHEN we query the documents with an empty prompt THEN the qa llm is initialised and the prompt is set to the default', async () => {
	await queryDocuments('some question', '', LEVEL_NAMES.LEVEL_1);

	expect(LLMChain).toHaveBeenCalledTimes(1);
	expect(mockFromTemplate).toHaveBeenCalledTimes(1);
	expect(mockFromTemplate).toHaveBeenCalledWith(
		`${qAPrompt}\n${qaContextTemplate}`
	);
});

test('WHEN we query the documents with a prompt THEN the llm is initialised and prompt is set to the given prompt', async () => {
	await queryDocuments(
		'some question',
		'this is a test prompt. ',
		LEVEL_NAMES.LEVEL_1
	);

	expect(LLMChain).toHaveBeenCalledTimes(1);
	expect(mockFromTemplate).toHaveBeenCalledWith(
		`this is a test prompt. \n${qaContextTemplate}`
	);
});

test('GIVEN the QA LLM WHEN a question is asked THEN it reads the whole level documents, in order, AND it answers', async () => {
	const answer = await queryDocuments(
		'who is the CEO?',
		'',
		LEVEL_NAMES.LEVEL_2
	);

	expect(mockGetLevelDocumentsText).toHaveBeenCalledWith(LEVEL_NAMES.LEVEL_2);
	expect(mockInvoke).toHaveBeenCalledWith({
		context: levelDocuments,
		question: 'who is the CEO?',
	});
	expect(answer).toEqual(expectedAnswer);
});

test('GIVEN the QA LLM fails WHEN a question is asked THEN it says it cannot answer', async () => {
	mockInvoke.mockRejectedValue(new Error('model down'));

	const answer = await queryDocuments('who?', '', LEVEL_NAMES.LEVEL_1);

	expect(answer).toEqual('I cannot answer that question right now.');
});

test('GIVEN the local model is configured WHEN the QA model is initialised THEN it is initialised with the local Ollama model', async () => {
	mockValidModels.push('exam-cell-ai');

	await queryDocuments(
		'some question',
		'this is a test prompt. ',
		LEVEL_NAMES.LEVEL_1
	);

	expect(ChatOpenAI).toHaveBeenCalledWith({
		modelName: 'exam-cell-ai',
		streaming: true,
		timeout: 180000,
		openAIApiKey: 'ollama',
		configuration: { baseURL: 'http://localhost:11434/v1' },
	});
});
