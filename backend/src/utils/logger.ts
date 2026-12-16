/**
 * Backend logging.
 *
 * `logDebug` output includes whole prompts, model responses and chat history,
 * so it is only printed when LOG_LEVEL is set to "debug" (or when running in
 * development, where seeing that trace is the point). Everything at info and
 * above is always printed.
 */

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const priorities: Record<LogLevel, number> = {
	debug: 10,
	info: 20,
	warn: 30,
	error: 40,
};

function configuredLevel(): LogLevel {
	const configured = process.env.LOG_LEVEL?.toLowerCase();
	if (configured && configured in priorities) {
		return configured as LogLevel;
	}
	return process.env.NODE_ENV === 'development' ? 'debug' : 'info';
}

function isEnabled(level: LogLevel) {
	return priorities[level] >= priorities[configuredLevel()];
}

function logDebug(...args: unknown[]) {
	if (isEnabled('debug')) console.debug(...args);
}

function logInfo(...args: unknown[]) {
	if (isEnabled('info')) console.log(...args);
}

function logWarn(...args: unknown[]) {
	if (isEnabled('warn')) console.warn(...args);
}

function logError(...args: unknown[]) {
	if (isEnabled('error')) console.error(...args);
}

export { logDebug, logInfo, logWarn, logError };
