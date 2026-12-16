/**
 * Creates backend/.env and frontend/.env from their .env.example files, so a
 * fresh copy of the project runs without any manual setup. Runs at the end of
 * `npm run setup`. Files that already exist are left alone.
 */
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);

for (const part of ['backend', 'frontend']) {
	const env = new URL(`${part}/.env`, root);
	const example = new URL(`${part}/.env.example`, root);
	if (existsSync(env)) {
		console.log(`[setup] ${part}/.env already exists, leaving it as it is`);
		continue;
	}
	copyFileSync(example, env);
	if (part === 'backend') {
		// a random secret for signing session cookies
		const text = readFileSync(env, 'utf8').replace(
			/^SESSION_SECRET=.*$/m,
			`SESSION_SECRET=${randomUUID()}`
		);
		writeFileSync(env, text);
	}
	console.log(`[setup] created ${part}/.env`);
}
