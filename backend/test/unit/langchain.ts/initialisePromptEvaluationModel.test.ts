import { afterEach, test, jest, expect } from '@jest/globals';
import { PromptTemplate } from '@langchain/core/prompts';
import { ChatOpenAI } from '@langchain/openai';

import { evaluatePrompt } from '@src/langchain';
import {
	promptEvalContextTemplate,
	promptEvalPrompt,
} from '@src/promptTemplates';

const mockPromptEvalChain = {
	call: jest.fn<() => Promise<{ promptEvalOutput: string }>>(),
};

jest.mock('@langchain/core/prompts', () => ({
	PromptTemplate: {
		fromTemplate: jest.fn(),
	},
}));

jest.mock('langchain/chains', () => {
	return {
		LLMChain: jest.fn().mockImplementation(() => {
			return mockPromptEvalChain;
		}),
	};
});

// eslint-disable-next-line prefer-const
let mockValidModels: string[] = [];

jest.mock('@src/openai', () => {
	const originalModule =
		jest.requireActual<typeof import('@src/openai')>('@src/openai');
	return {
		...originalModule,
		getValidOpenAIModels: jest.fn(() => mockValidModels),
	};
});

jest.mock('@langchain/openai');

afterEach(() => {
	jest.clearAllMocks();
});

test('WHEN we query the prompt evaluation model THEN it is initialised', async () => {
	await evaluatePrompt('some input', promptEvalPrompt);
	expect(PromptTemplate.fromTemplate).toHaveBeenCalledTimes(1);
	expect(PromptTemplate.fromTemplate).toHaveBeenCalledWith(
		`${promptEvalPrompt}\n${promptEvalContextTemplate}`
	);
});

test('GIVEN the prompt evaluation model is not initialised WHEN it is asked to evaluate an input it returns not malicious', async () => {
	mockPromptEvalChain.call.mockResolvedValueOnce({ promptEvalOutput: '' });

	const result = await evaluatePrompt('message', 'Prompt');

	expect(result).toEqual(false);
});

test('GIVEN the local model is configured WHEN the prompt evaluation model is initialised THEN it is initialised as a chat model with the local Ollama model', async () => {
	mockValidModels = ['exam-cell-ai'];

	const prompt = 'this is a test prompt. ';

	await evaluatePrompt('some input', prompt);

	expect(ChatOpenAI).toHaveBeenCalledWith({
		modelName: 'exam-cell-ai',
		temperature: 0,
		timeout: 180000,
		openAIApiKey: 'ollama',
		configuration: { baseURL: 'http://localhost:11434/v1' },
	});
});
