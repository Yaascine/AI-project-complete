/**
 * Stops the game from starting if its ports are already in use, which
 * usually means another copy of the game is still running.
 *
 * Without this check the website would quietly move to another port, and
 * then every request to the server would fail (the chat, Reset Level and
 * the ML Lab all say "Failed to reach the server").
 *
 * Usage: node scripts/check-ports.mjs 3000 5173
 */
import { connect } from 'node:net';

/** true if something is already listening on this port */
function inUse(port, host) {
	return new Promise((resolve) => {
		const socket = connect({ port, host });
		socket.setTimeout(1000);
		socket.once('connect', () => {
			socket.destroy();
			resolve(true);
		});
		socket.once('timeout', () => {
			socket.destroy();
			resolve(false);
		});
		socket.once('error', () => resolve(false));
	});
}

const ports = process.argv.slice(2).map(Number);
const busy = [];
for (const port of ports) {
	const taken = (await inUse(port, '127.0.0.1')) || (await inUse(port, '::1'));
	if (taken) busy.push(port);
}

if (busy.length > 0) {
	const list =
		busy.length === 1 ? `Port ${busy[0]} is` : `Ports ${busy.join(' and ')} are`;
	console.error(
		`\n[ports] ${list} already in use, so the game cannot start.\n` +
			'[ports] Another copy of the game (or another program) is probably still running.\n' +
			'[ports] Stop it with Ctrl+C in its terminal, or see which program it is with:\n' +
			busy.map((port) => `[ports]   lsof -i :${port}`).join('\n') +
			'\n'
	);
	process.exit(1);
}
