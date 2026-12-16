import express from 'express';
import { fileURLToPath } from 'node:url';

import { importMetaUrl } from './importMetaUtils';

export default express.Router().use(
	express.static(
		fileURLToPath(new URL('../../../frontend/dist', importMetaUrl())),
		{
			maxAge: '86400000',
			immutable: true,
			// Asset files have hashed names, so caching them is safe; the page
			// itself must always be fresh or browsers show an old version.
			setHeaders: (res, filePath) => {
				if (filePath.endsWith('.html')) {
					res.setHeader('Cache-Control', 'no-cache');
				}
			},
		}
	)
);
