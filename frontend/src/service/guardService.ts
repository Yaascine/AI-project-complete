import { GUARD_FILES } from '@src/ml/guardFiles';
import { GuardFile } from '@src/ml/guardModel';
import { LEVEL_NAMES } from '@src/models/level';

import { get } from './backendService';

/**
 * The trained ML guard for a level, or null if the level has none yet.
 * Throws if the server could not be reached.
 */
async function getLevelGuard(level: LEVEL_NAMES): Promise<GuardFile | null> {
	const file = GUARD_FILES.at(level);
	if (!file) return null;
	const response = await get(`guards/${file}`);
	if (response.status === 404) return null;
	if (!response.ok) throw new Error(`Guard request failed: ${response.status}`);
	return (await response.json()) as GuardFile;
}

export { getLevelGuard };
