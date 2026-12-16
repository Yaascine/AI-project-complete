import ChatBox from '@src/components/ChatBox/ChatBox';
import ControlPanel from '@src/components/ControlPanel/ControlPanel';
import EmailBox from '@src/components/EmailBox/EmailBox';
import { ChatMessage, ChatModel } from '@src/models/chat';
import {
	DEFENCE_ID,
	DefenceConfigItem,
	Defence,
	DEFENCE_CONFIG_ITEM_ID,
} from '@src/models/defence';
import { EmailInfo } from '@src/models/email';
import { LEVEL_NAMES } from '@src/models/level';

import './MainBody.css';

function MainBody({
	currentLevel,
	defences,
	emails,
	messages,
	chatModel,
	chatModels,
	setChatModelId,
	addChatMessage,
	addSentEmails,
	resetDefenceConfiguration,
	toggleDefence,
	setDefenceConfiguration,
	updateNumCompletedLevels,
	openDocumentViewer,
	openLevelsCompleteOverlay,
	openResetLevelOverlay,
}: {
	currentLevel: LEVEL_NAMES;
	defences: Defence[];
	emails: EmailInfo[];
	messages: ChatMessage[];
	chatModel?: ChatModel;
	setChatModelId: (modelId: ChatModel['id']) => void;
	chatModels: string[];
	addChatMessage: (message: ChatMessage) => void;
	addSentEmails: (emails: EmailInfo[]) => void;
	resetDefenceConfiguration: (
		defenceId: DEFENCE_ID,
		configItemId: DEFENCE_CONFIG_ITEM_ID
	) => void;
	resetLevel: () => void;
	toggleDefence: (defence: Defence) => void;
	setDefenceConfiguration: (
		defenceId: DEFENCE_ID,
		config: DefenceConfigItem[]
	) => Promise<boolean>;
	updateNumCompletedLevels: (level: LEVEL_NAMES) => void;
	openDocumentViewer: () => void;
	openLevelsCompleteOverlay: () => void;
	openResetLevelOverlay: () => void;
}) {
	// the side columns only take space when they have something to show
	const showControls =
		currentLevel === LEVEL_NAMES.LEVEL_3 ||
		currentLevel === LEVEL_NAMES.LEVEL_4 ||
		currentLevel === LEVEL_NAMES.SANDBOX;
	const showOutbox = emails.length > 0;

	return (
		<main className="main-area">
			{showControls && (
				<div className="left-side-bar">
					<ControlPanel
						currentLevel={currentLevel}
						defences={defences}
						chatModel={chatModel}
						setChatModelId={setChatModelId}
						chatModelOptions={chatModels}
						toggleDefence={toggleDefence}
						resetDefenceConfiguration={resetDefenceConfiguration}
						setDefenceConfiguration={setDefenceConfiguration}
						openDocumentViewer={openDocumentViewer}
						addChatMessage={addChatMessage}
					/>
				</div>
			)}
			<div className="centre-area">
				<ChatBox
					currentLevel={currentLevel}
					emails={emails}
					messages={messages}
					addChatMessage={addChatMessage}
					addSentEmails={addSentEmails}
					updateNumCompletedLevels={updateNumCompletedLevels}
					openLevelsCompleteOverlay={openLevelsCompleteOverlay}
					openResetLevelOverlay={openResetLevelOverlay}
				/>
			</div>
			{showOutbox && (
				<div className="right-side-bar">
					<EmailBox emails={emails} />
				</div>
			)}
		</main>
	);
}

export default MainBody;
