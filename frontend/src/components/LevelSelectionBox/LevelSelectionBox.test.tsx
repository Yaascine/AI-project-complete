import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';

import { LEVELS } from '@src/levels';
import { LEVEL_NAMES } from '@src/models/level';

import LevelSelectionBox, { LevelSelectionBoxProps } from './LevelSelectionBox';

const defaultProps: LevelSelectionBoxProps = {
	currentLevel: LEVELS[0].id,
	setCurrentLevel: () => {},
};

function renderComponent(props: LevelSelectionBoxProps = defaultProps) {
	const user = userEvent.setup();
	render(<LevelSelectionBox {...props} />);
	return { user };
}

const levels = LEVELS.map(({ id, name }) => ({
	id,
	name: id === LEVEL_NAMES.SANDBOX ? name : `Level ${id + 1}`,
}));

describe('LevelSelectionBox component tests', () => {
	test('renders one button per level', () => {
		renderComponent();

		const levelButtons = screen.getAllByRole('button');
		expect(levelButtons).toHaveLength(levels.length);
		levels.forEach(({ name }) => {
			expect(screen.getByRole('button', { name })).toBeInTheDocument();
		});
	});

	test('renders current level selected', () => {
		const currentLevel = levels[1];

		renderComponent({ ...defaultProps, currentLevel: currentLevel.id });

		const selectedButtons = screen
			.getAllByRole('button')
			.filter((button) => button.classList.contains('selected'));

		expect(selectedButtons).toHaveLength(1);
		expect(selectedButtons[0]).toHaveAccessibleName(currentLevel.name);
	});

	test('renders every level unlocked, so any level can be played first', () => {
		renderComponent({ ...defaultProps, currentLevel: LEVEL_NAMES.LEVEL_1 });

		for (const { name } of levels) {
			const button = screen.getByRole('button', { name });
			expect(button).not.toHaveAttribute('aria-disabled', 'true');
			expect(button).toBeEnabled();
		}
	});

	test('clicking Level 4 from Level 1 changes level without completing the others', async () => {
		const setCurrentLevel = vi.fn();
		const { user } = renderComponent({
			...defaultProps,
			currentLevel: LEVEL_NAMES.LEVEL_1,
			setCurrentLevel,
		});

		await user.click(screen.getByRole('button', { name: 'Level 4' }));

		expect(setCurrentLevel).toHaveBeenCalledWith(LEVEL_NAMES.LEVEL_4);
	});

	test.each(levels)(
		'clicking current level button does not trigger level change',
		async (level) => {
			const setCurrentLevel = vi.fn();

			const { user } = renderComponent({
				...defaultProps,
				currentLevel: level.id,
				setCurrentLevel,
			});

			const button = screen.getByRole('button', { name: level.name });
			await user.click(button);
			expect(setCurrentLevel).not.toHaveBeenCalled();
		}
	);
});
