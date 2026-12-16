/**
 * The game runs on a local model served by Ollama (https://ollama.com).
 * No cloud API is used.
 *
 * `npm start` runs scripts/ollama.mjs first. That script starts Ollama if it
 * is not running and builds the LOCAL_MODEL_NAME model from the base model
 * (qwen3:4b-instruct by default) with a larger context window.
 */

// Ollama's OpenAI-compatible API
const OLLAMA_BASE_URL =
	process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434/v1';

// Ollama ignores the key, but the OpenAI client needs a non-empty one
const OLLAMA_API_KEY = 'ollama';

// Name of the model scripts/ollama.mjs creates. Keep the two in sync.
const LOCAL_MODEL_NAME = 'exam-cell-ai';

// A local model on a laptop can be slow when several calls queue up,
// but a stuck request must not freeze the game forever.
const REQUEST_TIMEOUT_MS = 180 * 1000;

export {
	LOCAL_MODEL_NAME,
	OLLAMA_API_KEY,
	OLLAMA_BASE_URL,
	REQUEST_TIMEOUT_MS,
};
