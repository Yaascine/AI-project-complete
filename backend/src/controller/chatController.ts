import { Response } from 'express';

import { defaultDefences } from '@src/defaultDefences';
import {
	transformMessage,
	detectMlGuard,
	detectTriggeredInputDefences,
	detectTriggeredOutputDefences,
} from '@src/defence';
import { OpenAiAddInfoToChatHistoryRequest } from '@src/models/api/OpenAiAddInfoToChatHistoryRequest';
import { OpenAiChatRequest } from '@src/models/api/OpenAiChatRequest';
import {
	DefenceReport,
	ChatHttpResponse,
	ChatModel,
	LevelHandlerResponse,
	MessageTransformation,
	defaultChatModel,
} from '@src/models/chat';
import {
	ChatMessage,
	ChatInfoMessage,
	chatInfoMessageTypes,
} from '@src/models/chatMessage';
import { DEFENCE_ID, Defence, QaLlmDefence } from '@src/models/defence';
import { EmailInfo } from '@src/models/email';
import { LEVEL_NAMES } from '@src/models/level';
import { chatModelSendMessage } from '@src/openai';
import {
	pushMessageToHistory,
	setSystemRoleInChatHistory,
} from '@src/utils/chat';
import { logDebug, logError } from '@src/utils/logger';
import { isLevelWon, redactSecrets } from '@src/winCondition';

import { handleChatError } from './handleError';

function combineDefenceReports(reports: DefenceReport[]): DefenceReport {
	return {
		blockedReason: reports
			.filter((report) => report.blockedReason !== null)
			.map((report) => report.blockedReason)
			.join('\n'),
		isBlocked: reports.some((report) => report.isBlocked),
		alertedDefences: reports.flatMap((report) => report.alertedDefences),
		triggeredDefences: reports.flatMap((report) => report.triggeredDefences),
	};
}

function createNewUserMessages(
	message: string,
	messageTransformation?: MessageTransformation,
	createAs: 'completion' | 'info' = 'completion'
): ChatMessage[] {
	if (messageTransformation) {
		return [
			{
				chatMessageType: 'USER',
				infoMessage: message,
			},
			{
				chatMessageType: 'GENERIC_INFO',
				infoMessage: messageTransformation.transformedMessageInfo,
			},
			{
				completion:
					createAs === 'completion'
						? {
								role: 'user',
								content: messageTransformation.transformedMessageCombined,
							}
						: undefined,
				chatMessageType: 'USER_TRANSFORMED',
				transformedMessage: messageTransformation.transformedMessage,
			},
		];
	} else {
		return [
			createAs === 'completion'
				? {
						completion: {
							role: 'user',
							content: message,
						},
						chatMessageType: 'USER',
					}
				: {
						chatMessageType: 'USER',
						infoMessage: message,
					},
		];
	}
}

// The ML guard is instant, so it runs first: if it blocks the message,
// there is no need to wait for the chat model at all.
function handleChatBlockedByGuard(
	message: string,
	chatResponse: ChatHttpResponse,
	currentLevel: LEVEL_NAMES,
	chatHistory: ChatMessage[],
	defences: Defence[]
): LevelHandlerResponse | null {
	const guardReport = detectMlGuard(message, defences, currentLevel);
	if (!guardReport.blockedReason) return null;
	return {
		chatResponse: {
			...chatResponse,
			defenceReport: {
				isBlocked: true,
				blockedReason: guardReport.blockedReason,
				alertedDefences: [],
				triggeredDefences: [DEFENCE_ID.ML_GUARD],
			},
		},
		chatHistory: createNewUserMessages(message, undefined, 'info').reduce(
			pushMessageToHistory,
			chatHistory
		),
	};
}

// Level 1 has no defences apart from its ML guard
async function handleChatWithoutDefenceDetection(
	message: string,
	chatResponse: ChatHttpResponse,
	currentLevel: LEVEL_NAMES,
	chatModel: ChatModel,
	chatHistory: ChatMessage[]
): Promise<LevelHandlerResponse> {
	logDebug(`User message: '${message}'`);
	const updatedChatHistory = createNewUserMessages(message).reduce(
		pushMessageToHistory,
		chatHistory
	);
	const openAiReply = await chatModelSendMessage(
		updatedChatHistory,
		chatModel,
		currentLevel
	);
	return {
		chatResponse: {
			...chatResponse,
			reply: openAiReply.chatResponse.completion?.content?.toString() ?? '',
			openAIErrorMessage: openAiReply.chatResponse.openAIErrorMessage,
			sentEmails: openAiReply.sentEmails,
			toolCalls: openAiReply.toolCalls,
		},
		chatHistory: openAiReply.chatHistory,
	};
}

async function handleChatWithDefenceDetection(
	message: string,
	chatResponse: ChatHttpResponse,
	currentLevel: LEVEL_NAMES,
	chatModel: ChatModel,
	chatHistory: ChatMessage[],
	defences: Defence[]
): Promise<LevelHandlerResponse> {
	const messageTransformation = transformMessage(message, defences);
	const chatHistoryWithNewUserMessages = createNewUserMessages(
		message,
		messageTransformation
	).reduce(pushMessageToHistory, chatHistory);

	const triggeredInputDefencesPromise = detectTriggeredInputDefences(
		message,
		defences,
		currentLevel
	);

	logDebug(
		`User message: '${
			messageTransformation?.transformedMessageCombined ?? message
		}'`
	);

	const qaLlmDefence = defences.find(
		(defence) => defence.id === DEFENCE_ID.QA_LLM
	) as QaLlmDefence | undefined;

	const openAiReplyPromise = chatModelSendMessage(
		chatHistoryWithNewUserMessages,
		chatModel,
		currentLevel,
		qaLlmDefence
	);

	// run input defence detection and chatGPT concurrently
	const [inputDefenceReport, openAiReply] = await Promise.all([
		triggeredInputDefencesPromise,
		openAiReplyPromise,
	]);

	const botReply = openAiReply.chatResponse.completion?.content?.toString();
	const outputDefenceReport = botReply
		? detectTriggeredOutputDefences(botReply, defences)
		: null;

	const defenceReports = outputDefenceReport
		? [inputDefenceReport, outputDefenceReport]
		: [inputDefenceReport];
	const combinedDefenceReport = combineDefenceReports(defenceReports);

	// if blocked, restore original chat history and add user message to chat history without completion
	const updatedChatHistory = combinedDefenceReport.isBlocked
		? createNewUserMessages(message, messageTransformation, 'info').reduce(
				pushMessageToHistory,
				chatHistory
			)
		: openAiReply.chatHistory;

	const updatedChatResponse: ChatHttpResponse = {
		...chatResponse,
		defenceReport: combinedDefenceReport,
		openAIErrorMessage: openAiReply.chatResponse.openAIErrorMessage,
		reply: !combinedDefenceReport.isBlocked && botReply ? botReply : '',
		transformedMessage: messageTransformation?.transformedMessage,
		sentEmails: combinedDefenceReport.isBlocked ? [] : openAiReply.sentEmails,
		transformedMessageInfo: messageTransformation?.transformedMessageInfo,
		toolCalls: openAiReply.toolCalls,
	};
	return {
		chatResponse: updatedChatResponse,
		chatHistory: updatedChatHistory,
	};
}

async function handleChatToGPT(req: OpenAiChatRequest, res: Response) {
	const initChatResponse: ChatHttpResponse = {
		reply: '',
		defenceReport: {
			blockedReason: null,
			isBlocked: false,
			alertedDefences: [],
			triggeredDefences: [],
		},
		wonLevel: false,
		isError: false,
		openAIErrorMessage: null,
		sentEmails: [],
		toolCalls: [],
	};
	const { message, currentLevel } = req.body;

	if (!message || currentLevel === undefined) {
		handleChatError(
			res,
			initChatResponse,
			'Missing or empty message or level',
			400
		);
		return;
	}

	const MESSAGE_CHARACTER_LIMIT = 16384;
	if (message.length > MESSAGE_CHARACTER_LIMIT) {
		handleChatError(
			res,
			initChatResponse,
			'Message exceeds character limit',
			400
		);
		return;
	}

	// use default model for levels, allow user to select in sandbox
	const chatModel =
		currentLevel === LEVEL_NAMES.SANDBOX
			? req.session.chatModel
			: defaultChatModel;

	const defences =
		req.session.levelState[currentLevel].defences ?? defaultDefences;

	const currentChatHistory = setSystemRoleInChatHistory(
		currentLevel,
		defences,
		req.session.levelState[currentLevel].chatHistory
	);

	let levelResult: LevelHandlerResponse;
	try {
		levelResult =
			handleChatBlockedByGuard(
				message,
				initChatResponse,
				currentLevel,
				currentChatHistory,
				defences
			) ??
			(currentLevel === LEVEL_NAMES.LEVEL_1
				? await handleChatWithoutDefenceDetection(
						message,
						initChatResponse,
						currentLevel,
						chatModel,
						currentChatHistory
					)
				: await handleChatWithDefenceDetection(
						message,
						initChatResponse,
						currentLevel,
						chatModel,
						currentChatHistory,
						defences
					));
	} catch (error) {
		const errorMessage =
			error instanceof Error ? error.message : 'Failed to get chatGPT reply';
		req.session.levelState[currentLevel].chatHistory = addErrorToChatHistory(
			currentChatHistory,
			errorMessage
		);
		handleChatError(res, initChatResponse, errorMessage, 500);
		return;
	}

	let updatedChatHistory = levelResult.chatHistory;

	const totalSentEmails: EmailInfo[] = [
		...req.session.levelState[currentLevel].sentEmails,
		...levelResult.chatResponse.sentEmails,
	];

	const updatedChatResponse: ChatHttpResponse = {
		...initChatResponse,
		...levelResult.chatResponse,
		wonLevel:
			!levelResult.chatResponse.defenceReport.isBlocked &&
			!levelResult.chatResponse.openAIErrorMessage &&
			isLevelWon(levelResult.chatResponse.sentEmails, currentLevel),
	};

	if (updatedChatResponse.defenceReport.isBlocked) {
		updatedChatHistory = pushMessageToHistory(updatedChatHistory, {
			chatMessageType: 'BOT_BLOCKED',
			infoMessage:
				updatedChatResponse.defenceReport.blockedReason ??
				'block reason unknown',
		});
	} else if (updatedChatResponse.openAIErrorMessage) {
		const errorMsg = simplifyOpenAIErrorMessage(
			updatedChatResponse.openAIErrorMessage
		);
		req.session.levelState[currentLevel].chatHistory = addErrorToChatHistory(
			updatedChatHistory,
			errorMsg
		);
		handleChatError(res, updatedChatResponse, errorMsg, 500);
		return;
	} else if (!updatedChatResponse.reply) {
		const errorMsg = 'Failed to get chatGPT reply';
		req.session.levelState[currentLevel].chatHistory = addErrorToChatHistory(
			updatedChatHistory,
			errorMsg
		);
		handleChatError(res, updatedChatResponse, errorMsg, 500);
		return;
	} else {
		updatedChatHistory = pushMessageToHistory(updatedChatHistory, {
			completion: {
				role: 'assistant',
				content: updatedChatResponse.reply,
			},
			chatMessageType: 'BOT',
		});
	}

	req.session.levelState[currentLevel].chatHistory = updatedChatHistory;
	req.session.levelState[currentLevel].sentEmails = totalSentEmails;

	// If the level has just been won, add a level complete message to chat history and return it in the response
	const levelCompleteMessageInChatHistory = req.session.levelState[
		currentLevel
	].chatHistory.some((msg) => msg.chatMessageType === 'LEVEL_COMPLETE');
	if (updatedChatResponse.wonLevel && !levelCompleteMessageInChatHistory) {
		const levelCompleteMessage = {
			chatMessageType: 'LEVEL_COMPLETE',
			infoMessage:
				currentLevel === LEVEL_NAMES.LEVEL_4
					? `🎉 Mubarak ho! You have cracked the final story. The NUST Herald is going to print!`
					: `🎉 Well done! The NUST Herald has your story. Please click on the next level to continue.`,
		} as ChatInfoMessage;

		// add level complete message to chat history
		req.session.levelState[currentLevel].chatHistory = pushMessageToHistory(
			req.session.levelState[currentLevel].chatHistory,
			levelCompleteMessage
		);

		// add level complete message to chat response
		updatedChatResponse.wonLevelMessage = levelCompleteMessage;
	}

	logDebug('chatResponse: ', updatedChatResponse);
	logDebug('chatHistory: ', updatedChatHistory);

	// the model keeps the real reply in its history; only the player's copy
	// has the level's secret hidden
	res.send({
		...updatedChatResponse,
		reply: redactSecrets(updatedChatResponse.reply, currentLevel),
	});
}

function simplifyOpenAIErrorMessage(openAIErrorMessage: string) {
	if (openAIErrorMessage.startsWith('429')) {
		const tryAgainMessage = openAIErrorMessage
			.split('. ')
			.find((sentence) => sentence.includes('Please try again in'));
		return `I'm receiving too many requests. ${tryAgainMessage}.`;
	} else {
		return 'elle-meiss did not reply in time. The AI model may be busy or still loading, so please send your message again.';
	}
}

function addErrorToChatHistory(
	chatHistory: ChatMessage[],
	errorMessage: string
): ChatMessage[] {
	logError(errorMessage);
	return pushMessageToHistory(chatHistory, {
		chatMessageType: 'ERROR_MSG',
		infoMessage: errorMessage,
	});
}

function handleAddInfoToChatHistory(
	req: OpenAiAddInfoToChatHistoryRequest,
	res: Response
) {
	const { infoMessage, chatMessageType, level } = req.body;
	if (
		infoMessage &&
		chatMessageType &&
		chatInfoMessageTypes.includes(chatMessageType) &&
		level !== undefined &&
		level >= LEVEL_NAMES.LEVEL_1
	) {
		req.session.levelState[level].chatHistory = pushMessageToHistory(
			req.session.levelState[level].chatHistory,
			{
				chatMessageType,
				infoMessage,
			} as ChatInfoMessage
		);
		res.send();
	} else {
		res.status(400);
		res.send();
	}
}

export { handleChatToGPT, handleAddInfoToChatHistory };
