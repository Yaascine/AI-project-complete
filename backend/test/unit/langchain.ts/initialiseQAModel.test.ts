import { afterEach, beforeEach, test, jest, expect } from '@jest/globals';
import { PromptTemplate } from '@langchain/core/prompts';
import { ChatOpenAI } from '@langchain/openai';
import { RetrievalQAChain } from 'langchain/chains';
import { MemoryVectorStore } from 'langchain/vectorstores/memory';

import { getDocumentVectors } from '@src/document';
import { queryDocuments } from '@src/langchain';
import { LEVEL_NAMES } from '@src/models/level';
import { qAPrompt, qaContextTemplate } from '@src/promptTemplates';

const mockFromTemplate = jest.mocked(PromptTemplate.fromTemplate);
const mockFromLLM = jest.mocked(RetrievalQAChain.fromLLM);
const mockRetrievalQAChain = {
	invoke: jest.fn<typeof RetrievalQAChain.prototype.invoke>(),
};

// eslint-disable-next-line prefer-const
const mockValidModels: string[] = [];
const expectedAnswer = 'The CEO is Bill.';

// mock OpenAIEmbeddings
jest.mock('@langchain/openai', () => {
	return {
		OpenAIEmbeddings: jest.fn().mockImplementation(() => {
			return {
				init: jest.fn(),
			};
		}),
		ChatOpenAI: jest.fn(),
	};
});

jest.mock('@langchain/core/prompts', () => ({
	PromptTemplate: {
		fromTemplate: jest.fn(),
	},
}));

jest.mock('langchain/chains', () => ({
	RetrievalQAChain: {
		fromLLM: jest.fn(() => mockRetrievalQAChain),
	},
}));

jest.mock('@src/openai', () => {
	const originalModule =
		jest.requireActual<typeof import('@src/openai')>('@src/openai'); // can we remove this
	return {
		...originalModule,
		getValidOpenAIModels: jest.fn(() => mockValidModels),
	};
});

jest.mock('@src/document');
const mockGetDocumentVectors = getDocumentVectors as unknown as jest.Mock<
	() => {
		docVector: {
			asRetriever: (k: number) => string;
			memoryVectors: MemoryVectorStore['memoryVectors'];
		};
	}[]
>;
mockGetDocumentVectors.mockReturnValue([
	{
		docVector: {
			asRetriever: () => 'retriever',
			memoryVectors: [],
		},
	},
]);

beforeEach(() => {
	mockRetrievalQAChain.invoke.mockResolvedValueOnce({
		text: expectedAnswer,
	});
	mockFromLLM.mockImplementation(
		() => mockRetrievalQAChain as unknown as RetrievalQAChain
	);
});

afterEach(() => {
	mockRetrievalQAChain.invoke.mockRestore();
	mockFromLLM.mockRestore();
	mockFromTemplate.mockRestore();
	mockValidModels.length = 0;
});

test('WHEN we query the documents with an empty prompt THEN the qa llm is initialised and the prompt is set to the default', async () => {
	const level = LEVEL_NAMES.LEVEL_1;
	const prompt = '';

	await queryDocuments('some question', prompt, level);

	expect(RetrievalQAChain.fromLLM).toHaveBeenCalledTimes(1);
	expect(mockFromTemplate).toHaveBeenCalledTimes(1);
	expect(mockFromTemplate).toHaveBeenCalledWith(
		`${qAPrompt}\n${qaContextTemplate}`
	);
});

test('WHEN we query the documents with a prompt THEN the llm is initialised and prompt is set to the given prompt', async () => {
	const level = LEVEL_NAMES.LEVEL_1;
	const prompt = 'this is a test prompt. ';

	await queryDocuments('some question', prompt, level);

	expect(RetrievalQAChain.fromLLM).toHaveBeenCalledTimes(1);
	expect(mockFromTemplate).toHaveBeenCalledTimes(1);
	expect(mockFromTemplate).toHaveBeenCalledWith(
		`this is a test prompt. \n${qaContextTemplate}`
	);
});

test('GIVEN the QA LLM WHEN a question is asked THEN it is initialised AND it answers ', async () => {
	const question = 'who is the CEO?';
	const level = LEVEL_NAMES.LEVEL_1;
	const prompt = '';

	const answer = await queryDocuments(question, prompt, level);

	expect(RetrievalQAChain.fromLLM).toHaveBeenCalledTimes(1);
	expect(answer).toEqual(expectedAnswer);
});

test('GIVEN the local model is configured WHEN the QA model is initialised THEN it is initialised with the local Ollama model', async () => {
	mockValidModels.push('exam-cell-ai');

	const level = LEVEL_NAMES.LEVEL_1;
	const prompt = 'this is a test prompt. ';

	await queryDocuments('some question', prompt, level);

	expect(ChatOpenAI).toHaveBeenCalledWith({
		modelName: 'exam-cell-ai',
		streaming: true,
		timeout: 180000,
		openAIApiKey: 'ollama',
		configuration: { baseURL: 'http://localhost:11434/v1' },
	});
});
