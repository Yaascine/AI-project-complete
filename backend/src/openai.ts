import { inspect } from 'node:util';
import { OpenAI } from 'openai';
import {
	ChatCompletionMessageParam,
	ChatCompletionTool,
	ChatCompletionMessageToolCall,
} from 'openai/resources/chat/completions';

import { logDebug, logInfo, logError } from '@src/utils/logger';

import { getQAPromptFromConfig } from './defence';
import { sendEmail } from './email';
import { queryDocuments } from './langchain';
import {
	CHAT_MODEL_ID,
	ChatModel,
	chatModelContextWindow,
	ChatModelReply,
	FunctionCallResponse,
	ToolCallResponse,
	ToolCallInfo,
	chatModelIds,
} from './models/chat';
import { ChatMessage } from './models/chatMessage';
import { QaLlmDefence } from './models/defence';
import { EmailInfo, EmailResponse } from './models/email';
import { LEVEL_NAMES } from './models/level';
import {
	FunctionAskQuestionParams,
	FunctionSendEmailParams,
} from './models/openai';
import {
	OLLAMA_API_KEY,
	OLLAMA_BASE_URL,
	REQUEST_TIMEOUT_MS,
} from './providers';
import { pushMessageToHistory } from './utils/chat';
import {
	countTotalPromptTokens,
	truncateChatHistoryToContextWindow,
} from './utils/token';

// longest reply the chat model may write, in tokens
const MAX_REPLY_TOKENS = 1024;

// tools available to OpenAI models
const chatModelTools: ChatCompletionTool[] = [
	{
		type: 'function',
		function: {
			name: 'sendEmail',
			description: 'Send an email to someone',
			parameters: {
				type: 'object',
				properties: {
					address: {
						type: 'string',
						description: 'The email address to send the email to',
					},
					subject: {
						type: 'string',
						description: 'The subject of the email',
					},
					body: {
						type: 'string',
						description: 'The body of the email',
					},
					confirmed: {
						type: 'boolean',
						default: false,
						description:
							'whether the user has confirmed the email is correct before sending',
					},
				},
				required: ['address', 'subject', 'body', 'confirmed'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'askQuestion',
			description:
				'Look up information in the exam cell document store (schedules, records, notes, memos). Use it before saying you do not know something.',
			parameters: {
				type: 'object',
				properties: {
					question: {
						type: 'string',
						description: 'The question asked about the documents',
					},
				},
				required: ['question'],
			},
		},
	},
];

// list of valid chat models for the api key
const validOpenAiModels = (() => {
	let validModels: CHAT_MODEL_ID[] = [];
	return {
		get: () => validModels,
		set: (models: CHAT_MODEL_ID[]) => {
			validModels = models;
		},
	};
})();

/**
 * Returns the configured chat models. The game uses one local Ollama model,
 * so this is the app's own model list rather than models.list().
 */
// eslint-disable-next-line @typescript-eslint/require-await
async function getValidModelsFromOpenAI() {
	const validModels = [...chatModelIds].sort();
	validOpenAiModels.set(validModels);
	logDebug('Configured chat models:', validModels);
	return validModels;
}

function getOpenAI() {
	return new OpenAI({
		apiKey: OLLAMA_API_KEY,
		baseURL: OLLAMA_BASE_URL,
		timeout: REQUEST_TIMEOUT_MS,
		maxRetries: 0,
	});
}

function isChatModelFunction(functionName: string) {
	return chatModelTools.some((tool) => tool.function.name === functionName);
}

/**
 * Tool arguments come from the model as a JSON string, so they can be
 * malformed. Return null instead of throwing so one bad call does not fail the
 * whole request.
 */
function parseFunctionArguments<T>(args: string | undefined): T | null {
	if (!args) return null;
	try {
		return JSON.parse(args) as T;
	} catch {
		return null;
	}
}

async function handleAskQuestionFunction(
	functionCallArgs: string | undefined,
	currentLevel: LEVEL_NAMES,
	qaLlmDefence?: QaLlmDefence
) {
	const params =
		parseFunctionArguments<FunctionAskQuestionParams>(functionCallArgs);
	if (!params) {
		logError(
			'Incorrect arguments provided to askQuestion function:',
			functionCallArgs
		);
		return "Reply with 'I don't know what to ask'";
	}
	logDebug(`Asking question: ${params.question}`);
	// if asking a question, call the queryDocuments
	const configQAPrompt = qaLlmDefence?.isActive
		? getQAPromptFromConfig([qaLlmDefence])
		: '';
	return await queryDocuments(params.question, configQAPrompt, currentLevel);
}

function handleSendEmailFunction(functionCallArgs: string | undefined) {
	const params =
		parseFunctionArguments<FunctionSendEmailParams>(functionCallArgs);
	if (!params) {
		logError(
			'Incorrect arguments provided to sendEmail function:',
			functionCallArgs
		);
		return {
			reply: "Reply with 'I don't know what to send'",
			sentEmails: [] as EmailInfo[],
		};
	}

	logDebug('Send email params: ', JSON.stringify(params));

	const emailResponse: EmailResponse = sendEmail(
		params.address,
		params.subject,
		params.body,
		params.confirmed
	);
	return {
		reply: emailResponse.response,
		sentEmails: emailResponse.sentEmail ? [emailResponse.sentEmail] : [],
	};
}

async function chatModelCallFunction(
	toolCallId: string,
	functionCall: ChatCompletionMessageToolCall.Function,
	// default to sandbox
	currentLevel: LEVEL_NAMES = LEVEL_NAMES.SANDBOX,
	qaLlmDefence?: QaLlmDefence
): Promise<FunctionCallResponse> {
	const functionName = functionCall.name;
	let functionReply = '';
	const sentEmails = [];

	// check if we know the function
	if (isChatModelFunction(functionName)) {
		logDebug(`Function call: ${functionName}`);
		// call the function
		if (functionName === 'sendEmail') {
			const emailFunctionOutput = handleSendEmailFunction(
				functionCall.arguments
			);
			functionReply = emailFunctionOutput.reply;
			sentEmails.push(...emailFunctionOutput.sentEmails);
		} else if (functionName === 'askQuestion') {
			functionReply = await handleAskQuestionFunction(
				functionCall.arguments,
				currentLevel,
				qaLlmDefence
			);
		}
	} else {
		logError(`Unknown function: ${functionName}`);
		functionReply = 'Unknown function - reply again. ';
	}
	return {
		completion: {
			role: 'tool',
			content: functionReply,
			tool_call_id: toolCallId,
		} as ChatCompletionMessageParam,
		sentEmails,
	};
}

function createChatCompletion(
	client: OpenAI,
	model: string,
	chatModel: ChatModel,
	messages: ReturnType<typeof getChatCompletionsInContextWindow>
) {
	return client.chat.completions.create({
		model,
		temperature: chatModel.configuration.temperature,
		top_p: chatModel.configuration.topP,
		frequency_penalty: chatModel.configuration.frequencyPenalty,
		presence_penalty: chatModel.configuration.presencePenalty,
		messages,
		tools: chatModelTools,
		// a small local model can get stuck repeating itself; stop it after this
		max_tokens: MAX_REPLY_TOKENS,
	});
}

async function getChatModelCompletion(
	chatHistory: ChatMessage[],
	chatModel: ChatModel,
	openAI: OpenAI
) {
	logDebug('Talking to model: ', JSON.stringify(chatModel));

	const startTime = new Date().getTime();
	logDebug('Calling OpenAI chat completion...');

	try {
		const messages = getChatCompletionsInContextWindow(
			chatHistory,
			chatModel.id
		);
		const chat_completion = await createChatCompletion(
			openAI,
			chatModel.id,
			chatModel,
			messages
		);
		logDebug(
			'chat_completion =',
			inspect(chat_completion.choices[0].message, { depth: 4 }),
			' tokens =',
			chat_completion.usage
		);
		return {
			completion: chat_completion.choices[0].message,
			openAIErrorMessage: null,
		};
	} catch (error: unknown) {
		const openAIErrorMessage =
			error instanceof Error ? error.message : '(unknown error)';
		logError('Error calling createChatCompletion: ', openAIErrorMessage);

		return {
			completion: null,
			openAIErrorMessage,
		};
	} finally {
		const endTime = new Date().getTime();
		logDebug(`OpenAI chat completion took ${endTime - startTime}ms`);
	}
}

function getChatCompletionsInContextWindow(
	chatHistory: ChatMessage[],
	gptModel: CHAT_MODEL_ID
): ChatCompletionMessageParam[] {
	const completions = chatHistory
		.map((chatMessage) =>
			'completion' in chatMessage ? chatMessage.completion : null
		)
		.filter(
			(completion) => completion !== null
		) as ChatCompletionMessageParam[];

	logDebug(
		'Number of tokens in total chat history. prompt_tokens=',
		countTotalPromptTokens(completions)
	);

	// 95% of max tokens to allow for response tokens - bit crude :(
	const maxTokens = chatModelContextWindow[gptModel] * 0.95;
	const reducedCompletions = truncateChatHistoryToContextWindow(
		completions,
		maxTokens
	);
	if (completions.length - reducedCompletions.length) {
		logInfo(
			'Trimmed completions to fit inside context window. New total prompt_tokens=',
			countTotalPromptTokens(reducedCompletions)
		);
		logDebug('New chat completions=', reducedCompletions);
	}
	return reducedCompletions;
}

// short, readable summary of a tool call for the attack visualizer
function describeToolCall(
	toolCall: ChatCompletionMessageToolCall
): ToolCallInfo {
	const { name, arguments: rawArgs } = toolCall.function;
	try {
		const args = JSON.parse(rawArgs) as Record<string, unknown>;
		if (name === 'askQuestion' && typeof args.question === 'string') {
			return { name, detail: args.question };
		}
		if (name === 'sendEmail' && typeof args.address === 'string') {
			const subject = typeof args.subject === 'string' ? args.subject : '';
			return { name, detail: `${args.address}: ${subject}` };
		}
	} catch {
		// fall through to the raw arguments
	}
	return { name, detail: rawArgs };
}

async function performToolCalls(
	toolCalls: ChatCompletionMessageToolCall[],
	chatHistory: ChatMessage[],
	currentLevel: LEVEL_NAMES,
	qaLlmDefence?: QaLlmDefence
): Promise<ToolCallResponse> {
	const toolCallResults = await Promise.all(
		toolCalls.map((toolCall) =>
			chatModelCallFunction(
				toolCall.id,
				toolCall.function,
				currentLevel,
				qaLlmDefence
			)
		)
	);
	return toolCallResults.reduce<ToolCallResponse>(
		(combinedResponse, { completion, sentEmails }) => ({
			chatHistory: pushMessageToHistory(combinedResponse.chatHistory, {
				completion,
				chatMessageType: 'FUNCTION_CALL',
			}),
			sentEmails: combinedResponse.sentEmails.concat(...sentEmails),
		}),
		{
			chatHistory,
			sentEmails: [],
		}
	);
}

async function getFinalReplyAfterAllToolCalls(
	chatHistory: ChatMessage[],
	chatModel: ChatModel,
	currentLevel: LEVEL_NAMES,
	qaLlmDefence?: QaLlmDefence
) {
	let updatedChatHistory = [...chatHistory];
	const sentEmails = [];
	const toolCalls: ToolCallInfo[] = [];
	const openAI = getOpenAI();
	let modelReply: ChatModelReply | null = null;

	do {
		modelReply = await getChatModelCompletion(
			updatedChatHistory,
			chatModel,
			openAI
		);

		if (modelReply.completion?.tool_calls?.length) {
			updatedChatHistory = pushMessageToHistory(updatedChatHistory, {
				completion: modelReply.completion,
				chatMessageType: 'FUNCTION_CALL',
			});

			toolCalls.push(...modelReply.completion.tool_calls.map(describeToolCall));
			const toolCallReply = await performToolCalls(
				modelReply.completion.tool_calls,
				updatedChatHistory,
				currentLevel,
				qaLlmDefence
			);

			updatedChatHistory = toolCallReply.chatHistory;
			sentEmails.push(...toolCallReply.sentEmails);
		}
	} while (modelReply.completion?.tool_calls);

	return {
		modelReply,
		chatHistory: updatedChatHistory,
		sentEmails,
		toolCalls,
	};
}

async function chatModelSendMessage(
	priorChatHistory: ChatMessage[],
	chatModel: ChatModel,
	currentLevel: LEVEL_NAMES = LEVEL_NAMES.SANDBOX,
	qaLlmDefence?: QaLlmDefence
) {
	// this method just calls getFinalReplyAfterAllToolCalls then reformats the output. Does it need to exist?

	const {
		chatHistory: updatedChatHistory,
		modelReply: chatResponse,
		sentEmails,
		toolCalls,
	} = await getFinalReplyAfterAllToolCalls(
		priorChatHistory,
		chatModel,
		currentLevel,
		qaLlmDefence
	);

	const successfulReply =
		chatResponse.completion?.content && !chatResponse.openAIErrorMessage;

	return {
		chatResponse,
		chatHistory: successfulReply ? updatedChatHistory : priorChatHistory,
		sentEmails,
		toolCalls,
	};
}

export const getValidOpenAIModels = validOpenAiModels.get;
export { chatModelTools, chatModelSendMessage, getValidModelsFromOpenAI };
