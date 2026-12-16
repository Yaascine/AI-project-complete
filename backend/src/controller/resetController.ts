import { Response } from 'express';

import { getSandboxDocumentMetas } from '@src/document';
import {
	LevelResetRequest,
	LevelResetResponseBody,
} from '@src/models/api/LevelResetRequest';
import {
	ProgressResetRequest,
	ProgressResetResponseBody,
} from '@src/models/api/ProgressResetRequest';
import { defaultChatModel } from '@src/models/chat';
import { LEVEL_NAMES, getInitialLevelStates } from '@src/models/level';
import { logDebug } from '@src/utils/logger';
import { redactChatHistory } from '@src/winCondition';

import { validateLevel } from './requestValidators';

function handleResetProgress(
	req: ProgressResetRequest,
	res: Response<ProgressResetResponseBody>
) {
	const level = validateLevel(res, req.query.level);
	if (level === null) return;

	logDebug('Resetting progress for all levels');
	req.session.levelState = getInitialLevelStates();
	req.session.chatModel = defaultChatModel;

	const chatModel =
		level === LEVEL_NAMES.SANDBOX ? req.session.chatModel : undefined;
	const availableDocs =
		level === LEVEL_NAMES.SANDBOX ? getSandboxDocumentMetas() : undefined;

	res.send({
		emails: req.session.levelState[level].sentEmails,
		chatHistory: redactChatHistory(
			req.session.levelState[level].chatHistory,
			level
		),
		defences: req.session.levelState[level].defences,
		chatModel,
		availableDocs,
	});
}

function handleResetLevel(
	req: LevelResetRequest,
	res: Response<LevelResetResponseBody>
) {
	const level = validateLevel(res, Number(req.params.level) as LEVEL_NAMES);
	if (level === null) return;

	logDebug(`Resetting progress for level ${level}`);
	req.session.levelState[level].chatHistory = [];
	req.session.levelState[level].sentEmails = [];
	res.send({
		chatInfoMessage: {
			infoMessage: `Level progress reset`,
			chatMessageType: 'RESET_LEVEL',
		},
	});
}

export { handleResetProgress, handleResetLevel };
