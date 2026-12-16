import { describe, expect, jest, test } from '@jest/globals';
import { OpenAI } from 'openai';

import { getValidModelsFromOpenAI, getValidOpenAIModels } from '@src/openai';

jest.mock('openai');
jest.mock('@src/defence');

describe('getValidModelsFromOpenAI', () => {
	test('WHEN getValidModelsFromOpenAI is called THEN it returns the configured OpenRouter models without calling the models API', async () => {
		const validModels = await getValidModelsFromOpenAI();

		expect(validModels).toEqual(['exam-cell-ai']);
		expect(getValidOpenAIModels()).toEqual(validModels);
		expect(OpenAI).not.toHaveBeenCalled();
	});
});
