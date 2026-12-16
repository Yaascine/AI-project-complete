import { ReactNode, useState } from 'react';

/** A closed-by-default section, so each tab shows only the essentials first. */
function ShowMore({
	title,
	file,
	children,
}: {
	title: string;
	file?: string;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	return (
		<section className="ml-card ml-more">
			<button
				type="button"
				className="ml-more-toggle"
				aria-expanded={open}
				onClick={() => {
					setOpen((value) => !value);
				}}
			>
				<span aria-hidden="true">{open ? '▾' : '▸'}</span> {title}
			</button>
			{open && (
				<div className="ml-more-body">
					{children}
					{file && (
						<p className="ml-source">
							Source code: <code>{file}</code>
						</p>
					)}
				</div>
			)}
		</section>
	);
}

export default ShowMore;
