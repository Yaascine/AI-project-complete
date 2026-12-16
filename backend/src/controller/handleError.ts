import { Response } from 'express';

import { ChatHttpResponse } from '@src/models/chat';
import { logError } from '@src/utils/logger';

function sendErrorResponse(
	res: Response,
	statusCode: number,
	errorMessage: string
) {
	res.status(statusCode).send(errorMessage);
}

function handleChatError(
	res: Response,
	chatResponse: ChatHttpResponse,
	errorMsg: string,
	statusCode = 500
) {
	logError(errorMsg);
	const updatedChatResponse = {
		...chatResponse,
		reply: errorMsg,
		isError: true,
	};
	res.status(statusCode).send(updatedChatResponse);
}

export { sendErrorResponse, handleChatError };
