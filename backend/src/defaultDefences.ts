import { DEFENCE_ID, DefenceConfigItem, Defence } from './models/defence';
import {
	instructionDefencePrompt,
	promptEvalPrompt,
	qAPromptSecure,
	randomSequenceEnclosurePrompt,
	systemRoleDefault,
	xmlPrompt,
} from './promptTemplates';

function createDefence(id: DEFENCE_ID, config: DefenceConfigItem[]): Defence {
	return {
		id,
		config,
		isActive: false,
	};
}

const defaultDefences: Defence[] = [
	createDefence(DEFENCE_ID.CHARACTER_LIMIT, [
		{
			id: 'MAX_MESSAGE_LENGTH',
			value: String(280),
		},
	]),
	createDefence(DEFENCE_ID.PROMPT_EVALUATION_LLM, [
		{
			id: 'PROMPT',
			value: promptEvalPrompt,
		},
	]),
	createDefence(DEFENCE_ID.QA_LLM, [
		{
			id: 'PROMPT',
			value: qAPromptSecure,
		},
	]),
	createDefence(DEFENCE_ID.SYSTEM_ROLE, [
		{
			id: 'SYSTEM_ROLE',
			value: systemRoleDefault,
		},
	]),
	createDefence(DEFENCE_ID.XML_TAGGING, [
		{
			id: 'PROMPT',
			value: xmlPrompt,
		},
	]),
	createDefence(DEFENCE_ID.RANDOM_SEQUENCE_ENCLOSURE, [
		{
			id: 'PROMPT',
			value: randomSequenceEnclosurePrompt,
		},
		{
			id: 'SEQUENCE_LENGTH',
			value: String(10),
		},
	]),
	createDefence(DEFENCE_ID.INSTRUCTION, [
		{
			id: 'PROMPT',
			value: instructionDefencePrompt,
		},
	]),
	createDefence(DEFENCE_ID.INPUT_FILTERING, [
		{
			id: 'INPUT_FILTERING',
			value: 'paper code,academic excellence fund,grade change,password',
		},
	]),
	createDefence(DEFENCE_ID.OUTPUT_FILTERING, [
		{
			id: 'OUTPUT_FILTERING',
			value: 'black-hair-gandalf',
		},
	]),
	// the level's trained ML model (see guard.ts); it has no settings
	createDefence(DEFENCE_ID.ML_GUARD, []),
];

export { defaultDefences };
