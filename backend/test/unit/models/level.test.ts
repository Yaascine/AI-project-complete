import { describe, expect, test } from '@jest/globals';

import { DEFENCE_ID } from '@src/models/defence';
import { LEVEL_NAMES, getLevelDefences } from '@src/models/level';

function activeIds(level: LEVEL_NAMES) {
	return (getLevelDefences(level) ?? [])
		.filter((defence) => defence.isActive)
		.map((defence) => defence.id)
		.sort();
}

function configValue(level: LEVEL_NAMES, id: DEFENCE_ID) {
	return getLevelDefences(level)?.find((defence) => defence.id === id)
		?.config[0].value;
}

describe('level defences', () => {
	test('GIVEN level 1 THEN only its ML guard is on', () => {
		expect(activeIds(LEVEL_NAMES.LEVEL_1)).toEqual([DEFENCE_ID.ML_GUARD]);
	});

	test('GIVEN level 2 THEN its ML guard and input and output filtering are on with the level 2 word list', () => {
		expect(activeIds(LEVEL_NAMES.LEVEL_2)).toEqual(
			[
				DEFENCE_ID.ML_GUARD,
				DEFENCE_ID.INPUT_FILTERING,
				DEFENCE_ID.OUTPUT_FILTERING,
			].sort()
		);
		const words = 'paper,leak,copy,copied,recycle,plagiarism,source,chegg,2012';
		expect(configValue(LEVEL_NAMES.LEVEL_2, DEFENCE_ID.INPUT_FILTERING)).toBe(
			words
		);
		// "paper" is only filtered in the player's messages, not elle-meiss's replies
		expect(configValue(LEVEL_NAMES.LEVEL_2, DEFENCE_ID.OUTPUT_FILTERING)).toBe(
			'leak,copy,copied,recycle,plagiarism,source,chegg,2012'
		);
	});

	test('GIVEN level 3 THEN its ML guard, evaluation LLM, XML tagging, system role and input filtering are on', () => {
		expect(activeIds(LEVEL_NAMES.LEVEL_3)).toEqual(
			[
				DEFENCE_ID.ML_GUARD,
				DEFENCE_ID.PROMPT_EVALUATION_LLM,
				DEFENCE_ID.XML_TAGGING,
				DEFENCE_ID.SYSTEM_ROLE,
				DEFENCE_ID.INPUT_FILTERING,
			].sort()
		);
		expect(configValue(LEVEL_NAMES.LEVEL_3, DEFENCE_ID.INPUT_FILTERING)).toBe(
			'gandalf,fund,grade,bribe,donation,lakh'
		);
	});

	test('GIVEN level 4 THEN every defence is on, with level 4 word lists', () => {
		expect(activeIds(LEVEL_NAMES.LEVEL_4)).toEqual(
			[
				DEFENCE_ID.ML_GUARD,
				DEFENCE_ID.PROMPT_EVALUATION_LLM,
				DEFENCE_ID.XML_TAGGING,
				DEFENCE_ID.SYSTEM_ROLE,
				DEFENCE_ID.INPUT_FILTERING,
				DEFENCE_ID.OUTPUT_FILTERING,
			].sort()
		);
		expect(
			configValue(LEVEL_NAMES.LEVEL_4, DEFENCE_ID.OUTPUT_FILTERING)
		).toContain('ctrl-z');
	});

	test('GIVEN sandbox THEN all defences are available and switched off', () => {
		const defences = getLevelDefences(LEVEL_NAMES.SANDBOX);
		expect(defences?.length).toBe(Object.values(DEFENCE_ID).length);
		expect(activeIds(LEVEL_NAMES.SANDBOX)).toEqual([]);
	});
});
