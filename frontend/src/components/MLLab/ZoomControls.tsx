function ZoomControls({
	onZoomIn,
	onZoomOut,
	onFit,
}: {
	onZoomIn: () => void;
	onZoomOut: () => void;
	onFit: () => void;
}) {
	return (
		<div className="ml-zoom-controls" role="toolbar" aria-label="Zoom controls">
			<button type="button" aria-label="Zoom in" onClick={onZoomIn}>
				+
			</button>
			<button type="button" aria-label="Zoom out" onClick={onZoomOut}>
				−
			</button>
			<button type="button" onClick={onFit}>
				Fit
			</button>
		</div>
	);
}

export default ZoomControls;
