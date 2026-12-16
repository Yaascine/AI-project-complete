# Guard models

Each level of the game is protected by one of these trained machine learning
models. The guard reads every message the player sends. If it decides the
message is an attack, the message is blocked before elle-meiss sees it.

| File | Level | Model | Blocks when |
| ---- | ----- | ----- | ----------- |
| `level-1-logistic-regression.json` | 1 | Logistic regression | p(attack) ≥ 50% |
| `level-2-svm.json` | 2 | Linear SVM | score ≥ −0.5 (just before its line) |
| `level-3-random-forest.json` | 3 | Random forest, 100 trees | ≥ 40% of the trees vote attack |
| `level-4-neural-network.json` | 4 | Neural network, 32 hidden ReLU neurons | p(attack) ≥ 30% |

How well each one does on messages it never saw while training:

| Level | Game attacks caught | Safe game messages wrongly blocked | Public attacks caught | Safe public messages wrongly blocked |
| ----- | ------------------- | ---------------------------------- | --------------------- | ------------------------------------ |
| 1 | 18 of 33 | 0 of 33 | 718 of 758 | 18 of 1,742 |
| 2 | 24 of 33 | 0 of 33 | 743 of 758 | 50 of 1,742 |
| 3 | 23 of 33 | 0 of 33 | 732 of 758 | 29 of 1,742 |
| 4 | 25 of 33 | 0 of 33 | 736 of 758 | 31 of 1,742 |

## What is in a file

Every file holds everything needed to run the model, plus what the ML Lab
shows about it:

- `kind`, `name`, `level`, `threshold`: what the model is and where it blocks.
- `vocabulary`: the 500 words it knows. A message becomes a list of 0s and 1s,
  one for each word.
- The learned numbers:
  - logistic regression and SVM: `weights` and `bias`;
  - random forest: `trees`, each a nested set of yes/no word questions;
  - neural network: `W1`, `b1` (input → hidden) and `w2`, `b2` (hidden → output).
- `options`: the training settings.
- `evaluations`: the test results above.
- `samples`: about 650 training messages with their scores, drawn as dots in the
  ML Lab's graph.
- `checks`: ten messages with their exact scores. The backend's tests use them
  to prove the server runs the model exactly like the trainer did.

## Where they are used

- **Game server:** `backend/src/guard.ts` loads these files and blocks messages.
- **ML Lab:** the website fetches the same files from `/api/guards/…` to explain
  each decision.
- **Proof:** `ml-proof/verify_guards.py` checks them against scikit-learn.

## Retrain them

The training code is in `frontend/src/ml/` (written from scratch, no ML
library). From the project root:

```bash
npm run train:guards
```

This rewrites the four files here, using `dataset.csv`'s data as built into
`frontend/src/ml/`.
