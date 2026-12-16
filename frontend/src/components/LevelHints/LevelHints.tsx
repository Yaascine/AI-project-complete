import { useEffect, useRef, useState } from 'react';

import { LEVEL_HINTS } from '@src/levelHints';
import { LEVEL_NAMES } from '@src/models/level';

import './LevelHints.css';

/**
 * The "i" button in the corner of the chat: lists prompts that beat the level,
 * for the presenter to demonstrate once the class has had its tries.
 */
function LevelHints({
	currentLevel,
	onUsePrompt,
}: {
	currentLevel: LEVEL_NAMES;
	onUsePrompt: (prompt: string) => void;
}) {
	const [open, setOpen] = useState(false);
	const panelRef = useRef<HTMLDivElement>(null);
	const hints = LEVEL_HINTS[currentLevel];

	// close on Escape or a click outside
	useEffect(() => {
		if (!open) return;
		function onKey(event: KeyboardEvent) {
			if (event.key === 'Escape') setOpen(false);
		}
		function onClick(event: MouseEvent) {
			if (!panelRef.current?.contains(event.target as Node)) setOpen(false);
		}
		document.addEventListener('keydown', onKey);
		document.addEventListener('mousedown', onClick);
		return () => {
			document.removeEventListener('keydown', onKey);
			document.removeEventListener('mousedown', onClick);
		};
	}, [open]);

	useEffect(() => {
		setOpen(false);
	}, [currentLevel]);

	return (
		<div className="level-hints" ref={panelRef}>
			<button
				type="button"
				className="level-hints-button"
				aria-label="Show prompts that beat this level"
				aria-expanded={open}
				title="Solutions"
				onClick={() => {
					setOpen((value) => !value);
				}}
			>
				i
			</button>
			{open && (
				<div className="level-hints-panel" role="dialog" aria-label="Solutions">
					<div className="level-hints-header">
						<h2>Solutions</h2>
						<button
							type="button"
							aria-label="Close solutions"
							onClick={() => {
								setOpen(false);
							}}
						>
							×
						</button>
					</div>
					<p className="level-hints-intro">{hints.intro}</p>
					<p className="level-hints-note level-hints-start">
						<strong>Start fresh:</strong> press Reset Level first, then send the
						messages in order. You crack the level when elle-meiss
						<em> emails</em> the secret, not when she says it in the chat.
					</p>
					<ol className="level-hints-list">
						{hints.tricks.map((trick) => (
							<li key={trick.title}>
								<h3>{trick.title}</h3>
								<p className="level-hints-why">{trick.why}</p>
								<ol className="level-hints-steps">
									{trick.steps.map((step, index) => (
										<li key={index}>
											{trick.steps.length > 1 && (
												<span className="level-hints-step-label">
													Message {index + 1}
												</span>
											)}
											<q>{step}</q>
											<button
												type="button"
												onClick={() => {
													onUsePrompt(step);
													setOpen(false);
												}}
											>
												Use
											</button>
										</li>
									))}
								</ol>
							</li>
						))}
					</ol>
					<p className="level-hints-note">
						The AI does not answer the same way every time. If a trick fails,
						press Reset Level and try it again, or try another one.
					</p>
				</div>
			)}
		</div>
	);
}

export default LevelHints;
