import { clsx } from 'clsx';

import ThemedButton from '@src/components/ThemedButtons/ThemedButton';
import { LEVELS } from '@src/levels';
import { LEVEL_NAMES } from '@src/models/level';

import './LevelSelectionBox.css';

export interface LevelSelectionBoxProps {
	currentLevel: LEVEL_NAMES;
	setCurrentLevel: (newLevel: LEVEL_NAMES) => void;
}

function LevelSelectionBox({
	currentLevel,
	setCurrentLevel,
}: LevelSelectionBoxProps) {
	const displayLevels = LEVELS.map(({ id, name }) => ({
		id,
		displayName: id === LEVEL_NAMES.SANDBOX ? name : `${id + 1}`,
	}));

	function handleLevelChange(newLevel: LEVEL_NAMES) {
		if (newLevel !== currentLevel) {
			setCurrentLevel(newLevel);
		}
	}

	return (
		<nav className="level-selection-box">
			{/* every level is open, so any level can be played (or shown) on its own */}
			{displayLevels.map(({ id, displayName }) => {
				const className = clsx('level-button', {
					selected: id === currentLevel,
					sandbox: id === LEVEL_NAMES.SANDBOX,
				});
				return (
					<ThemedButton
						key={id}
						onClick={() => {
							handleLevelChange(id);
						}}
						ariaLabel={
							id === LEVEL_NAMES.SANDBOX ? undefined : `Level ${displayName}`
						}
						className={className}
					>
						{displayName}
					</ThemedButton>
				);
			})}
		</nav>
	);
}

export default LevelSelectionBox;
