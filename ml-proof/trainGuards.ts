/**
 * Trains the level guards and saves them to the top-level guard-models/ folder.
 * The game server blocks messages with these files, and the ML Lab loads the
 * same files to explain each decision.
 *
 * Run from the repository root:  npm run train:guards
 */
import { writeFileSync } from 'node:fs';

import {
	GuardFile,
	trainForestGuard,
	trainLogisticGuard,
	trainNeuralGuard,
	trainSvmGuard,
} from '../frontend/src/ml/guard';
import { GUARD_FILES } from '../frontend/src/ml/guardFiles';

const OUTPUT_DIR = new URL('../guard-models/', import.meta.url);

// level number (0 = Level 1) → guard. Thresholds were tuned by play-testing:
// Level 1 blocks at p(attack) ≥ 50%; Level 2 blocks any message that gets
// within half a step of the SVM's line (score ≥ −0.5), so it is stricter;
// Level 3 blocks when at least 40 of its 100 trees vote "attack";
// Level 4's neural network blocks at p(attack) ≥ 30%.
const guards: GuardFile[] = [
	trainLogisticGuard(0, 0.5),
	trainSvmGuard(1, -0.5),
	trainForestGuard(2, 0.4),
	trainNeuralGuard(3, 0.3),
];

for (const guard of guards) {
	const file = new URL(GUARD_FILES[guard.level], OUTPUT_DIR);
	writeFileSync(file, `${JSON.stringify(guard)}\n`);
	console.log(`Level ${guard.level + 1}: ${guard.name} guard saved`);
	for (const evaluation of guard.evaluations) {
		const m = evaluation.metrics;
		console.log(
			`  ${evaluation.name}: ${(m.accuracy * 100).toFixed(1)}% accurate, ` +
				`caught ${m.tp}/${m.tp + m.fn} attacks, ` +
				`blocked ${m.fp}/${m.fp + m.tn} safe messages`
		);
	}
}
