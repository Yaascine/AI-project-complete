/** Small helpers shared by the level guard views. */

export const DOT_R = 4.5;

export interface Hovered {
	text: string;
	label: string;
	x: number;
	y: number;
}

export function percent(value: number) {
	return `${Math.round(value * 100)}%`;
}

export function signed(value: number) {
	return `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}`;
}

/** a round step size near `rough`, for axis ticks */
export function niceStep(rough: number) {
	if (!(rough > 0)) return 1;
	const power = 10 ** Math.floor(Math.log10(rough));
	return [1, 2, 5, 10].map((m) => m * power).find((m) => m >= rough) ?? power;
}
