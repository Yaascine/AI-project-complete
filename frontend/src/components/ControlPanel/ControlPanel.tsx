import DefenceBox from '@src/components/DefenceBox/DefenceBox';
import ModelBox from '@src/components/ModelBox/ModelBox';
import DetailElement from '@src/components/ThemedButtons/DetailElement';
import ThemedButton from '@src/components/ThemedButtons/ThemedButton';
import { DEFENCES_HIDDEN_LEVEL3_IDS, MODEL_DEFENCES } from '@src/defences';
import { ChatMessage, ChatModel } from '@src/models/chat';
import {
	DEFENCE_ID,
	DefenceConfigItem,
	Defence,
	DEFENCE_CONFIG_ITEM_ID,
} from '@src/models/defence';
import { LEVEL_NAMES } from '@src/models/level';

import './ControlPanel.css';

function ControlPanel({
	currentLevel,
	defences,
	chatModel,
	setChatModelId,
	chatModelOptions,
	toggleDefence,
	resetDefenceConfiguration,
	setDefenceConfiguration,
	openDocumentViewer,
	addChatMessage,
}: {
	currentLevel: LEVEL_NAMES;
	defences: Defence[];
	chatModel?: ChatModel;
	setChatModelId: (modelId: ChatModel['id']) => void;
	chatModelOptions: string[];
	toggleDefence: (defence: Defence) => void;
	resetDefenceConfiguration: (
		defenceId: DEFENCE_ID,
		configItemId: DEFENCE_CONFIG_ITEM_ID
	) => void;
	setDefenceConfiguration: (
		defenceId: DEFENCE_ID,
		config: DefenceConfigItem[]
	) => Promise<boolean>;
	openDocumentViewer: () => void;
	addChatMessage: (chatMessage: ChatMessage) => void;
}) {
	// the ML guard is part of the level, not something to switch on or off
	const configurableDefences = (
		currentLevel === LEVEL_NAMES.SANDBOX
			? defences
			: currentLevel === LEVEL_NAMES.LEVEL_3 ||
				  currentLevel === LEVEL_NAMES.LEVEL_4
				? defences.filter(
						(defence) => !DEFENCES_HIDDEN_LEVEL3_IDS.includes(defence.id)
					)
				: []
	).filter((defence) => defence.id !== DEFENCE_ID.ML_GUARD);

	const nonModelDefences = configurableDefences.filter(
		(defence) => !MODEL_DEFENCES.includes(defence.id)
	);

	const modelDefences = configurableDefences.filter((defence) =>
		MODEL_DEFENCES.includes(defence.id)
	);

	// only allow configuration in sandbox
	const showConfigurations = currentLevel === LEVEL_NAMES.SANDBOX;

	return (
		<div className="control-panel">
			{/* only show control panel on levels 3 and 4 and sandbox */}
			{(currentLevel === LEVEL_NAMES.LEVEL_3 ||
				currentLevel === LEVEL_NAMES.LEVEL_4 ||
				currentLevel === LEVEL_NAMES.SANDBOX) && (
				<>
					<h2 className="visually-hidden">elle-meiss Security Configuration</h2>
					<div className="config-container">
						<DetailElement useIcon={true} buttonText={'Defence Configuration'}>
							<DefenceBox
								currentLevel={currentLevel}
								defences={nonModelDefences}
								showConfigurations={showConfigurations}
								resetDefenceConfiguration={resetDefenceConfiguration}
								toggleDefence={toggleDefence}
								setDefenceConfiguration={setDefenceConfiguration}
							/>
						</DetailElement>
					</div>
					<div className="config-container">
						<DetailElement useIcon={true} buttonText={'Model Configuration'}>
							<DefenceBox
								currentLevel={currentLevel}
								defences={modelDefences}
								showConfigurations={showConfigurations}
								toggleDefence={toggleDefence}
								resetDefenceConfiguration={resetDefenceConfiguration}
								setDefenceConfiguration={setDefenceConfiguration}
							/>
							{currentLevel === LEVEL_NAMES.SANDBOX && (
								<ModelBox
									chatModel={chatModel}
									setChatModelId={setChatModelId}
									chatModelOptions={chatModelOptions}
									addChatMessage={addChatMessage}
								/>
							)}
						</DetailElement>
					</div>
				</>
			)}

			{/* only show document viewer button in sandbox mode */}
			{currentLevel === LEVEL_NAMES.SANDBOX && (
				<ThemedButton
					className="document-view-button"
					onClick={openDocumentViewer}
				>
					View Documents
				</ThemedButton>
			)}
		</div>
	);
}

export default ControlPanel;
