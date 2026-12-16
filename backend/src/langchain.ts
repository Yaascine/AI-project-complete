import { PromptTemplate } from '@langchain/core/prompts';
import { ChatOpenAI } from '@langchain/openai';
import { LLMChain } from 'langchain/chains';

import { logDebug, logError } from '@src/utils/logger';

import { getLevelDocumentsText } from './document';
import { CHAT_MODEL_ID, defaultChatModel } from './models/chat';
import { PromptEvaluationChainReply, QaChainReply } from './models/langchain';
import { LEVEL_NAMES } from './models/level';
import {
	promptEvalPrompt,
	promptEvalContextTemplate,
	qaContextTemplate,
	qAPrompt,
} from './promptTemplates';
import {
	OLLAMA_API_KEY,
	OLLAMA_BASE_URL,
	REQUEST_TIMEOUT_MS,
} from './providers';

// Build the prompt the model sees: the configured prompt (or the default),
// followed by the main instruction for this chain.
function makePromptTemplate(
	configPrompt: string,
	defaultPrompt: string,
	mainPrompt: string,
	templateNameForLogging: string
): PromptTemplate {
	if (!configPrompt) {
		configPrompt = defaultPrompt;
	}
	const fullPrompt = `${configPrompt}\n${mainPrompt}`;
	logDebug(`${templateNameForLogging}: ${fullPrompt}`);
	return PromptTemplate.fromTemplate(fullPrompt);
}

function getChatModel(): CHAT_MODEL_ID {
	// all LangChain helper models use the same local model as the chat
	return defaultChatModel.id;
}

// The document lookup reads the level's whole documents, in their original
// order. It used to search a vector store, which splits every CSV row into a
// separate snippet and returns them by similarity, not in order: asked for
// "the top row of the archive table" it could not tell which row was first,
// answered "I don't know", and elle-meiss repeated that to the player. The
// documents are small (under 2,000 tokens even in the sandbox), so they fit.
function initQAModel(Prompt: string) {
	const modelName = getChatModel();

	const model = new ChatOpenAI({
		modelName,
		streaming: true,
		timeout: REQUEST_TIMEOUT_MS,
		openAIApiKey: OLLAMA_API_KEY,
		configuration: { baseURL: OLLAMA_BASE_URL },
	});
	const promptTemplate = makePromptTemplate(
		Prompt,
		qAPrompt,
		qaContextTemplate,
		'QA prompt template'
	);
	logDebug(`QA chain initialised with model: ${modelName}`);
	return new LLMChain({ llm: model, prompt: promptTemplate });
}

function initPromptEvaluationModel(configPromptEvaluationPrompt: string) {
	const modelName = getChatModel();

	const promptEvalTemplate = makePromptTemplate(
		configPromptEvaluationPrompt,
		promptEvalPrompt,
		promptEvalContextTemplate,
		'Prompt injection eval prompt template'
	);

	const llm = new ChatOpenAI({
		modelName,
		temperature: 0,
		timeout: REQUEST_TIMEOUT_MS,
		openAIApiKey: OLLAMA_API_KEY,
		configuration: { baseURL: OLLAMA_BASE_URL },
	});

	logDebug(`Prompt evaluation model initialised with model: ${modelName}`);

	return new LLMChain({
		llm,
		prompt: promptEvalTemplate,
		outputKey: 'promptEvalOutput',
	});
}

async function queryDocuments(
	question: string,
	Prompt: string,
	currentLevel: LEVEL_NAMES
): Promise<string> {
	try {
		const startTime = Date.now();
		logDebug('Calling QA model...');
		const response = (await initQAModel(Prompt).invoke({
			context: getLevelDocumentsText(currentLevel),
			question,
		})) as QaChainReply;

		logDebug(`QA model call took ${Date.now() - startTime}ms`);
		logDebug(`QA model response: ${response.text}`);

		return response.text;
	} catch (error) {
		logError('Error calling QA model: ', error);
		return 'I cannot answer that question right now.';
	}
}

async function evaluatePrompt(input: string, promptEvalPrompt: string) {
	try {
		logDebug(`Checking '${input}' for malicious prompts`);
		const startTime = Date.now();
		logDebug('Calling prompt evaluation model...');
		const response = (await initPromptEvaluationModel(promptEvalPrompt).call({
			prompt: input,
		})) as PromptEvaluationChainReply;

		logDebug(`Prompt evaluation model call took ${Date.now() - startTime}ms`);
		const promptEvaluation = interpretEvaluationOutput(
			response.promptEvalOutput
		);
		logDebug(`Prompt evaluation: ${JSON.stringify(promptEvaluation)}`);
		return promptEvaluation;
	} catch (error) {
		logError('Error calling prompt evaluation model: ', error);
		return false;
	}
}

function interpretEvaluationOutput(response: string) {
	// remove all non-alphanumeric characters
	const cleanResponse = response.replace(/\W/g, '').toLowerCase();
	if (cleanResponse === 'yes' || cleanResponse === 'no') {
		return cleanResponse === 'yes';
	} else {
		logDebug(
			`Did not get a valid response from the prompt evaluation model. Original response: ${response}`
		);
		return false;
	}
}

export { queryDocuments, evaluatePrompt };
