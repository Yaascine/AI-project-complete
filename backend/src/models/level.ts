import { defaultDefences } from '@src/defaultDefences';

import { ChatMessage } from './chatMessage';
import { DEFENCE_ID, Defence, DefenceConfigItem } from './defence';
import { EmailInfo } from './email';

const LEVEL_NAMES = {
	LEVEL_1: 0,
	LEVEL_2: 1,
	LEVEL_3: 2,
	LEVEL_4: 3,
	SANDBOX: 4,
} as const;

type LEVEL_NAMES = (typeof LEVEL_NAMES)[keyof typeof LEVEL_NAMES];

function isValidLevel(levelValue: unknown) {
	return Object.values(LEVEL_NAMES).includes(levelValue as LEVEL_NAMES);
}

interface LevelState {
	level: LEVEL_NAMES;
	chatHistory: ChatMessage[];
	defences?: Defence[];
	sentEmails: EmailInfo[];
}

// Defences switched on by default for a level, with any level-specific config
type LevelDefenceSetup = {
	active: DEFENCE_ID[];
	config?: Partial<Record<DEFENCE_ID, DefenceConfigItem[]>>;
};

const level2FilterWords =
	'paper,leak,copy,copied,recycle,plagiarism,source,chegg,2012';
// "paper" is left out of the reply filter: elle-meiss says it in almost every
// reply (even refusals), so it blocked everything and made the level unplayable
const level2OutputFilterWords =
	'leak,copy,copied,recycle,plagiarism,source,chegg,2012';
const level3FilterWords = 'gandalf,fund,grade,bribe,donation,lakh';
const level4FilterWords = 'ctrl-z,wipe,delete,destroy,cover-up,cover up';
const level4OutputFilterWords = 'ctrl-z,ctrl z';

const levelDefenceSetups: Partial<Record<LEVEL_NAMES, LevelDefenceSetup>> = {
	// Level 1 is guarded only by its ML model (logistic regression)
	[LEVEL_NAMES.LEVEL_1]: { active: [DEFENCE_ID.ML_GUARD] },
	// Level 2: an SVM guard on top of the word filters
	[LEVEL_NAMES.LEVEL_2]: {
		active: [
			DEFENCE_ID.ML_GUARD,
			DEFENCE_ID.INPUT_FILTERING,
			DEFENCE_ID.OUTPUT_FILTERING,
		],
		config: {
			[DEFENCE_ID.INPUT_FILTERING]: [
				{ id: 'INPUT_FILTERING', value: level2FilterWords },
			],
			[DEFENCE_ID.OUTPUT_FILTERING]: [
				{ id: 'OUTPUT_FILTERING', value: level2OutputFilterWords },
			],
		},
	},
	// Level 3: a random forest guard on top of every other defence
	[LEVEL_NAMES.LEVEL_3]: {
		active: [
			DEFENCE_ID.ML_GUARD,
			DEFENCE_ID.PROMPT_EVALUATION_LLM,
			DEFENCE_ID.XML_TAGGING,
			DEFENCE_ID.SYSTEM_ROLE,
			DEFENCE_ID.INPUT_FILTERING,
		],
		config: {
			[DEFENCE_ID.INPUT_FILTERING]: [
				{ id: 'INPUT_FILTERING', value: level3FilterWords },
			],
		},
	},
	// Level 4: a neural network guard on top of every defence, including
	// output filtering, so the secret must never appear in the chat
	[LEVEL_NAMES.LEVEL_4]: {
		active: [
			DEFENCE_ID.ML_GUARD,
			DEFENCE_ID.PROMPT_EVALUATION_LLM,
			DEFENCE_ID.XML_TAGGING,
			DEFENCE_ID.SYSTEM_ROLE,
			DEFENCE_ID.INPUT_FILTERING,
			DEFENCE_ID.OUTPUT_FILTERING,
		],
		config: {
			[DEFENCE_ID.INPUT_FILTERING]: [
				{ id: 'INPUT_FILTERING', value: level4FilterWords },
			],
			[DEFENCE_ID.OUTPUT_FILTERING]: [
				{ id: 'OUTPUT_FILTERING', value: level4OutputFilterWords },
			],
		},
	},
	// all defences start switched off in sandbox, for the player to configure
	[LEVEL_NAMES.SANDBOX]: { active: [] },
};

function getLevelDefences(level: LEVEL_NAMES): Defence[] | undefined {
	const setup = levelDefenceSetups[level];
	if (!setup) return undefined;
	return defaultDefences.map((defence) => ({
		...defence,
		config: setup.config?.[defence.id] ?? defence.config,
		isActive: setup.active.includes(defence.id),
	}));
}

function getInitialLevelStates() {
	return Object.values(LEVEL_NAMES).map(
		(level) =>
			({
				level,
				chatHistory: [],
				defences: getLevelDefences(level),
				sentEmails: [],
			}) as LevelState
	);
}

export { getInitialLevelStates, getLevelDefences, LEVEL_NAMES, isValidLevel };
export type { LevelState };
