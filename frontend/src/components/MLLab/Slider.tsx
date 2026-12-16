import { useEffect, useState } from 'react';

/**
 * A range slider that only reports its value when the player lets go,
 * so the models retrain once per change instead of on every pixel.
 */
function Slider({
	label,
	value,
	min,
	max,
	step,
	format = (v) => String(v),
	onCommit,
}: {
	label: string;
	value: number;
	min: number;
	max: number;
	step: number;
	format?: (value: number) => string;
	onCommit: (value: number) => void;
}) {
	const [draft, setDraft] = useState(value);
	useEffect(() => {
		setDraft(value);
	}, [value]);

	function commit() {
		if (draft !== value) onCommit(draft);
	}

	return (
		<label className="ml-slider">
			<span className="ml-slider-label">
				{label} <strong>{format(draft)}</strong>
			</span>
			<input
				type="range"
				min={min}
				max={max}
				step={step}
				value={draft}
				onChange={(event) => {
					setDraft(Number(event.target.value));
				}}
				onPointerUp={commit}
				onKeyUp={commit}
				onBlur={commit}
			/>
		</label>
	);
}

export default Slider;
