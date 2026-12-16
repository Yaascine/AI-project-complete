import { ReactNode } from 'react';

/** One short line at the top of a tab saying what it shows. */
function Intro({ children }: { children: ReactNode }) {
	return <p className="ml-tab-hint">{children}</p>;
}

export default Intro;
