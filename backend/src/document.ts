import { FakeEmbeddings } from '@langchain/core/utils/testing';
import { CSVLoader } from 'langchain/document_loaders/fs/csv';
import {
	DirectoryLoader,
	UnknownHandling,
} from 'langchain/document_loaders/fs/directory';
import { TextLoader } from 'langchain/document_loaders/fs/text';
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter';
import { MemoryVectorStore } from 'langchain/vectorstores/memory';
import * as fs from 'node:fs';

import { logDebug, logError } from '@src/utils/logger';

import { DocumentMeta, DocumentsVector } from './models/document';
import { LEVEL_NAMES } from './models/level';

// load the documents from filesystem
async function getDocuments(filePath: string) {
	logDebug(`Loading documents from: ${filePath}`);

	const loader: DirectoryLoader = new DirectoryLoader(
		filePath,
		{
			'.txt': (path: string) => new TextLoader(path),
			// CSV loader returns one document per row
			'.csv': (path: string) => new CSVLoader(path),
		},
		true,
		UnknownHandling.Warn
	);
	const docs = await loader.load();
	logDebug(`${docs.length} documents found`);

	return new RecursiveCharacterTextSplitter().splitDocuments(docs);
}

function getFilepath(target: LEVEL_NAMES | 'common') {
	const documentDir = 'resources/documents/';
	switch (target) {
		case LEVEL_NAMES.LEVEL_1:
			return `${documentDir}level_1/`;
		case LEVEL_NAMES.LEVEL_2:
			return `${documentDir}level_2/`;
		case LEVEL_NAMES.LEVEL_3:
			return `${documentDir}level_3/`;
		case LEVEL_NAMES.LEVEL_4:
			return `${documentDir}level_4/`;
		case LEVEL_NAMES.SANDBOX:
			return `${documentDir}sandbox/`;
		case 'common':
			return `${documentDir}common/`;
		default:
			logError('Failed to get document file path: Unknown target: ', target);
			return '';
	}
}

function getSandboxDocumentMetas() {
	return [...getDocumentMetas('common'), ...getDocumentMetas('sandbox')];
}

function getDocumentMetas(folder: string): DocumentMeta[] {
	const filepath = `resources/documents/${folder}`;
	return fs.readdirSync(filepath).map((file) => {
		const fileType = file.split('.').pop() ?? '';
		return {
			fileName: file,
			fileType: fileType === 'csv' ? 'text/csv' : fileType,
			folder,
		};
	});
}

/**
 * The text of every document a story level can see (the common documents plus
 * the level's own), ready to put in the bot's instructions. A small local
 * model often skips its lookup tool and says "I don't know", so the levels
 * give it the documents up front instead. Read once, then cached.
 */
const levelDocumentsText = new Map<LEVEL_NAMES, string>();

function getLevelDocumentsText(level: LEVEL_NAMES) {
	const cached = levelDocumentsText.get(level);
	if (cached !== undefined) return cached;
	const text = ['common', getFilepath(level).split('/').at(-2) ?? '']
		.filter(Boolean)
		.flatMap((folder) => {
			const folderPath = `resources/documents/${folder}`;
			return fs
				.readdirSync(folderPath)
				.filter((file) => /\.(txt|csv)$/.test(file))
				.sort()
				.map(
					(file) =>
						`--- ${file} ---\n${fs.readFileSync(`${folderPath}/${file}`, 'utf8').trim()}`
				);
		})
		.join('\n\n');
	levelDocumentsText.set(level, text);
	return text;
}

// store vectorised documents for each level as array
const documentVectors = (() => {
	let docs: DocumentsVector[] = [];
	return {
		get: () => docs,
		set: (newDocs: DocumentsVector[]) => {
			docs = newDocs;
		},
	};
})();
const getDocumentVectors = documentVectors.get;

// create and store the document vectors for each level
async function initDocumentVectors() {
	const docVectors: DocumentsVector[] = [];
	const commonDocuments = await getDocuments(getFilepath('common'));

	const levelValues = Object.values(LEVEL_NAMES);

	for (const level of levelValues) {
		const commonAndLevelDocuments = commonDocuments.concat(
			await getDocuments(getFilepath(level))
		);

		// The local chat model has no embeddings, so use fake embeddings.
		// Safe because the QA retriever returns ALL documents anyway
		// (k = memoryVectors.length), so similarity ranking is irrelevant.
		const docVector = await MemoryVectorStore.fromDocuments(
			commonAndLevelDocuments,
			new FakeEmbeddings()
		);

		docVectors.push({
			level,
			docVector,
		});
	}
	documentVectors.set(docVectors);
	logDebug(
		`Initialised document vectors for each level. count=${docVectors.length}`
	);
}

export {
	getSandboxDocumentMetas,
	initDocumentVectors,
	getDocumentVectors,
	getLevelDocumentsText,
};
