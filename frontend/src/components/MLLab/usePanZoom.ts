import { PointerEvent, useCallback, useEffect, useRef, useState } from 'react';

export interface View {
	x: number;
	y: number;
	k: number;
}

const PADDING = 24;
const DRAG_THRESHOLD = 4;

export interface PanZoomOptions {
	minZoom?: number;
	maxZoom?: number;
	/**
	 * When fitting everything would shrink the content below this zoom (so
	 * its text is too small to read), the automatic fit uses this zoom
	 * instead and shows `focus` (in content coordinates) near the left edge.
	 * The Fit button still shows everything.
	 */
	readableZoom?: number;
	focus?: { x: number; y: number };
}

/**
 * Pan (drag) and zoom (wheel or buttons) for an SVG whose content is
 * `contentWidth` × `contentHeight`. Re-fits whenever `fitKey` changes.
 */
export function usePanZoom(
	contentWidth: number,
	contentHeight: number,
	fitKey: unknown,
	{ minZoom = 0.15, maxZoom = 6, readableZoom, focus }: PanZoomOptions = {}
) {
	const clamp = useCallback(
		(k: number) => Math.min(maxZoom, Math.max(minZoom, k)),
		[minZoom, maxZoom]
	);
	const ref = useRef<HTMLDivElement>(null);
	const [size, setSize] = useState({ width: 0, height: 0 });
	const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
	const drag = useRef<{
		x: number;
		y: number;
		vx: number;
		vy: number;
		moved: boolean;
	} | null>(null);
	const wasDragged = useRef(false);

	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const observer = new ResizeObserver(([entry]) => {
			setSize({
				width: entry.contentRect.width,
				height: entry.contentRect.height,
			});
		});
		observer.observe(element);
		return () => {
			observer.disconnect();
		};
	}, []);

	const fitAll = useCallback(() => {
		if (!size.width || !size.height || !contentWidth || !contentHeight) return;
		const k = clamp(
			Math.min(
				(size.width - PADDING * 2) / contentWidth,
				(size.height - PADDING * 2) / contentHeight
			)
		);
		setView({
			k,
			x: (size.width - contentWidth * k) / 2,
			y: (size.height - contentHeight * k) / 2,
		});
	}, [size, contentWidth, contentHeight, clamp]);

	// automatic fit: everything if it stays readable, else a readable close-up
	const autoFit = useCallback(() => {
		if (!size.width || !size.height || !contentWidth || !contentHeight) return;
		const fitK = Math.min(
			(size.width - PADDING * 2) / contentWidth,
			(size.height - PADDING * 2) / contentHeight
		);
		if (readableZoom === undefined || fitK >= readableZoom) {
			fitAll();
			return;
		}
		const k = clamp(readableZoom);
		const target = focus ?? { x: 0, y: contentHeight / 2 };
		const fitsWide = contentWidth * k <= size.width - PADDING * 2;
		const fitsTall = contentHeight * k <= size.height - PADDING * 2;
		setView({
			k,
			x: fitsWide
				? (size.width - contentWidth * k) / 2
				: PADDING - target.x * k,
			y: fitsTall
				? (size.height - contentHeight * k) / 2
				: size.height / 2 - target.y * k,
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [size, contentWidth, contentHeight, clamp, readableZoom, fitAll]);

	useEffect(() => {
		autoFit();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [size, fitKey]);

	const zoomAt = useCallback(
		(factor: number, px: number, py: number) => {
			setView((current) => {
				const k = clamp(current.k * factor);
				const ratio = k / current.k;
				return {
					k,
					x: px - (px - current.x) * ratio,
					y: py - (py - current.y) * ratio,
				};
			});
		},
		[clamp]
	);

	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		function onWheel(event: WheelEvent) {
			event.preventDefault();
			const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
			zoomAt(
				Math.exp(-event.deltaY * 0.0015),
				event.clientX - rect.left,
				event.clientY - rect.top
			);
		}
		element.addEventListener('wheel', onWheel, { passive: false });
		return () => {
			element.removeEventListener('wheel', onWheel);
		};
	}, [zoomAt]);

	function onPointerDown(event: PointerEvent<HTMLDivElement>) {
		if (event.button !== 0) return;
		if ((event.target as Element).closest('button, .ml-no-pan')) return;
		drag.current = {
			x: event.clientX,
			y: event.clientY,
			vx: view.x,
			vy: view.y,
			moved: false,
		};
	}

	function onPointerMove(event: PointerEvent<HTMLDivElement>) {
		const current = drag.current;
		if (!current) return;
		const dx = event.clientX - current.x;
		const dy = event.clientY - current.y;
		if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
		if (!current.moved) {
			current.moved = true;
			event.currentTarget.setPointerCapture(event.pointerId);
		}
		setView((v) => ({ ...v, x: current.vx + dx, y: current.vy + dy }));
	}

	function onPointerUp() {
		wasDragged.current = drag.current?.moved ?? false;
		drag.current = null;
	}

	return {
		ref,
		view,
		/** size of the canvas on screen, in pixels */
		size,
		/** the Fit button: show all of the content */
		fit: fitAll,
		zoomIn: () => {
			zoomAt(1.25, size.width / 2, size.height / 2);
		},
		zoomOut: () => {
			zoomAt(0.8, size.width / 2, size.height / 2);
		},
		/** true right after a drag, so a click at the end of a pan is ignored */
		consumeDrag: () => {
			const dragged = wasDragged.current;
			wasDragged.current = false;
			return dragged;
		},
		handlers: {
			onPointerDown,
			onPointerMove,
			onPointerUp,
			onPointerCancel: onPointerUp,
		},
	};
}
