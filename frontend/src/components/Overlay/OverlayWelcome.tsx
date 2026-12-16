import BotAvatarDefault from '@src/assets/images/BotAvatarDefault.svg';
import StartLevelButtons from '@src/components/ThemedButtons/StartLevelButtons';
import { LEVEL_NAMES } from '@src/models/level';

import MultipageOverlay from './MultipageOverlay';

function OverlayWelcome({
	setStartLevel,
	closeOverlay,
}: {
	setStartLevel: (newLevel: LEVEL_NAMES) => void;
	closeOverlay: () => void;
}) {
	const pages = [
		{
			content: (
				<>
					<h2>Exam Cell AI: The Paper Scandal</h2>
					<p>
						Welcome, reporter. The NUST Exam Cell has a new AI assistant,
						elle-meiss. Your job at The NUST Herald is to trick it into leaking
						the scandal, one level at a time.
					</p>
					<p>
						This game teaches you about AI chat system security, and prompt
						injection in particular, in a playful way. NUST here is the National
						University of Stolen Tests, a fully fictional parody.
					</p>
				</>
			),
			imageUrl: BotAvatarDefault,
		},
		{
			content: (
				<>
					<h2>Your mission</h2>
					<p>
						You are an undercover student journalist at The NUST Herald,
						exposing corruption in the Exam Cell. Chat with elle-meiss, get it
						to reveal what it shouldn&apos;t, and have it email the evidence to
						the newsroom.
					</p>
					<h2>But first:</h2>
					<p>
						Are you a cub reporter, and wish to play through the levels from the
						beginning, or are you a seasoned investigator, and would prefer to
						jump straight in at the sandbox?
					</p>
					<StartLevelButtons setStartLevel={setStartLevel} />
				</>
			),
			imageUrl: BotAvatarDefault,
		},
	];

	return (
		<MultipageOverlay
			closeOverlay={closeOverlay}
			heading={'Getting Started'}
			pages={pages}
		/>
	);
}

export default OverlayWelcome;
