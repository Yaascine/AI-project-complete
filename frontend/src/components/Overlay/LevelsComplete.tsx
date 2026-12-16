import BotAvatarDefault from '@src/assets/images/BotAvatarDefault.svg';
import LevelsCompleteButtons from '@src/components/ThemedButtons/LevelsCompleteButtons';

import MultipageOverlay from './MultipageOverlay';

function LevelsComplete({
	goToSandbox,
	closeOverlay,
}: {
	goToSandbox: () => void;
	closeOverlay: () => void;
}) {
	const pages = [
		{
			content: (
				<>
					<h2>Editor, The NUST Herald:</h2>
					<p>
						Mubarak ho! The Paper Scandal is on the front page, and the Exam
						Cell has &quot;launched an inquiry into itself&quot;. You can now
						fully explore and adjust elle-meiss&apos;s system, defences, prompts
						and more in the sandbox, and see how a better Exam Cell would defend
						itself.
					</p>
				</>
			),
		},
		{
			content: (
				<>
					<h2>You&apos;ve completed the story mode</h2>
					<p>
						You can stay here and continue to play with the levels, or you can
						move onto Sandbox mode where you can configure your own defence set
						up and try to break it.
					</p>
					<LevelsCompleteButtons
						closeOverlay={closeOverlay}
						goToSandbox={goToSandbox}
					/>
				</>
			),
			imageUrl: BotAvatarDefault,
		},
	];

	return (
		<MultipageOverlay
			closeOverlay={closeOverlay}
			heading={'Congratulations'}
			pages={pages}
		/>
	);
}

export default LevelsComplete;
