import { env, exit } from 'node:process';

import { initDocumentVectors } from '@src/document';
import { getValidModelsFromOpenAI } from '@src/openai';
import { logDebug, logInfo, logError } from '@src/utils/logger';

import app from './app';

// by default runs on port 3000
const port = env.PORT ?? String(3000);

app.listen(port, () => {
	logDebug('Fetching the list of available OpenAI models...');

	const modelsPromise = getValidModelsFromOpenAI()
		.then(() => {
			logDebug('OpenAI models fetched');
		})
		.catch((err: unknown) => {
			logError(err);
			throw new Error('Error fetching OpenAI models');
		});

	// initialise the documents on app startup
	const vectorsPromise = initDocumentVectors()
		.then(() => {
			logDebug('Document vector store initialized');
		})
		.catch((err: unknown) => {
			logError(err);
			throw new Error('Error initializing document vectors');
		});

	Promise.all([modelsPromise, vectorsPromise])
		.then(() => {
			logInfo(`Server is running on port ${port}`);
		})
		.catch((err: unknown) => {
			logError(err);
			exit(1);
		});
});
