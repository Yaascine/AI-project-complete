/**
 * Gets the local AI model ready before the game starts. Runs automatically
 * before `npm start` / `npm run dev` / `npm run start:prod`.
 *
 * 1. Starts Ollama if it is not running.
 * 2. Downloads the base model (qwen3:4b-instruct) if it is missing.
 * 3. Creates the game's model, "exam-cell-ai": the base model with a larger
 *    context window, so the documents and chat history fit.
 * 4. Loads the model into memory so the first message is not slow.
 *
 * Settings (optional, in backend/.env or the environment):
 *   OLLAMA_BASE_MODEL  base model to build from (default: qwen3:4b-instruct)
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { platform } from 'node:process';

// read OLLAMA_BASE_MODEL from backend/.env too
const envFile = new URL('../backend/.env', import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

const OLLAMA_URL = 'http://localhost:11434';
const BASE_MODEL = process.env.OLLAMA_BASE_MODEL ?? 'qwen3:4b-instruct';
// must match LOCAL_MODEL_NAME in backend/src/providers.ts
const GAME_MODEL = 'exam-cell-ai';
// must be larger than the window in backend/src/models/chat.ts
const CONTEXT_LENGTH = 8192;
const MAC_APP = '/Applications/Ollama.app';

const log = (message) => console.log(`[ollama] ${message}`);

function fail(message) {
	console.error(`\n[ollama] ${message}\n`);
	process.exit(1);
}

async function api(path, body) {
	const response = await fetch(`${OLLAMA_URL}${path}`, {
		method: body ? 'POST' : 'GET',
		headers: { 'Content-Type': 'application/json' },
		body: body ? JSON.stringify(body) : undefined,
	});
	if (!response.ok) {
		throw new Error(
			`${path} returned ${response.status}: ${await response.text()}`
		);
	}
	return response.json();
}

async function isRunning() {
	try {
		await api('/api/version');
		return true;
	} catch {
		return false;
	}
}

function findOllamaCli() {
	// `where` on Windows, `which` everywhere else
	const finder = platform === 'win32' ? 'where' : 'which';
	const which = spawnSync(finder, ['ollama'], { encoding: 'utf8' });
	if (which.status === 0) return which.stdout.trim().split(/\r?\n/)[0];
	const bundled = `${MAC_APP}/Contents/Resources/ollama`;
	return existsSync(bundled) ? bundled : null;
}

async function startOllama() {
	if (await isRunning()) {
		log('Ollama is running');
		return;
	}
	if (platform === 'darwin' && existsSync(MAC_APP)) {
		log('Starting the Ollama app...');
		spawnSync('open', ['-g', '-a', 'Ollama']);
	} else {
		const cli = findOllamaCli();
		if (!cli) {
			fail('Ollama is not installed. Get it from https://ollama.com/download');
		}
		log('Starting "ollama serve"...');
		spawn(cli, ['serve'], { detached: true, stdio: 'ignore' }).unref();
	}
	for (let i = 0; i < 60; i++) {
		if (await isRunning()) {
			log('Ollama is running');
			return;
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	fail(
		'Ollama did not start within 30 seconds. Open the Ollama app and try again.'
	);
}

async function hasModel(name) {
	const { models } = await api('/api/tags');
	const wanted = name.includes(':') ? name : `${name}:latest`;
	return models.some((model) => model.name === wanted);
}

async function pullBaseModel() {
	if (await hasModel(BASE_MODEL)) return;
	log(
		`Downloading ${BASE_MODEL}. This happens once and can take a few minutes...`
	);
	const cli = findOllamaCli();
	if (!cli)
		fail(`Could not find the ollama command. Run: ollama pull ${BASE_MODEL}`);
	const result = spawnSync(cli, ['pull', BASE_MODEL], { stdio: 'inherit' });
	if (result.status !== 0) fail(`Downloading ${BASE_MODEL} failed.`);
}

async function createGameModel() {
	// quick: it reuses the base model's files, so it is safe to run every time
	await api('/api/create', {
		model: GAME_MODEL,
		from: BASE_MODEL,
		parameters: { num_ctx: CONTEXT_LENGTH },
		stream: false,
	});
	log(
		`Model "${GAME_MODEL}" ready (${BASE_MODEL}, ${CONTEXT_LENGTH}-token context)`
	);
}

async function warmUp() {
	log('Loading the model into memory...');
	// an empty prompt just loads the model
	await api('/api/generate', {
		model: GAME_MODEL,
		prompt: '',
		keep_alive: '30m',
	});
	log('Model loaded');
}

try {
	await startOllama();
	await pullBaseModel();
	await createGameModel();
	await warmUp();
} catch (error) {
	fail(`Could not get the local model ready: ${error.message}`);
}
