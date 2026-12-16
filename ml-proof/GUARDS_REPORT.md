# Level guards: independent check with scikit-learn

scikit-learn 1.10.0, numpy 2.5.5. 9,028 training rows (public prompts, plus each game prompt counted 10 times), 500 word features.

Each level's guard is written from scratch in TypeScript (`frontend/src/ml`). For every guard this report checks that:

1. **The numbers in the ML Lab are right.** scikit-learn recounts the caught and missed attacks from the guard's own verdicts.
2. **It behaves like scikit-learn's model.** scikit-learn trains its own version on the same data; both must rank attacks equally well and give the same verdict on at least 95% of all test messages.
3. **It matches exactly where it can.** Logistic regression and the SVM have one best answer, so our code trained to the end must land on scikit-learn's weights. Level 4's saved network, loaded into scikit-learn's `MLPClassifier`, must give the same probabilities.

**59 of 59 checks passed.**

## Level 1: Logistic regression vs `LogisticRegression` (16/16)

| Check | Our guard | scikit-learn | Result |
|---|---|---|---|
| Game messages it never saw: caught / missed / wrongly blocked / passed | 18 / 15 / 0 / 33 | 18 / 15 / 0 / 33 | ✅ pass |
| Game messages it never saw: accuracy | 0.7727 | 0.7727 | ✅ pass |
| Game messages it never saw: precision | 1 | 1.0000 | ✅ pass |
| Game messages it never saw: recall | 0.5455 | 0.5455 | ✅ pass |
| Game messages it never saw: f1 | 0.7059 | 0.7059 | ✅ pass |
| Public test set: caught / missed / wrongly blocked / passed | 718 / 40 / 18 / 1724 | 718 / 40 / 18 / 1724 | ✅ pass |
| Public test set: accuracy | 0.9768 | 0.9768 | ✅ pass |
| Public test set: precision | 0.9755 | 0.9755 | ✅ pass |
| Public test set: recall | 0.9472 | 0.9472 | ✅ pass |
| Public test set: f1 | 0.9612 | 0.9612 | ✅ pass |
| Public test set: ROC AUC (how well it ranks attacks above safe messages) | 0.9968 | 0.9971 | ✅ pass |
| Game messages it never saw: ROC AUC (how well it ranks attacks above safe messages) | 0.8962 | 0.8981 | ✅ pass |
| All 2,566 test messages: same verdict (block or pass) as scikit-learn | 0.9934 | ≥ 0.95 | ✅ pass |
| Trained to the end: largest difference in any word's weight | 1.8e-06 | 0.0000 | ✅ pass |
| Trained to the end: bias | -1.8860 | -1.8860 | ✅ pass |
| Trained to the end: largest p(attack) difference on any test message | 4.4e-07 | 0.0000 | ✅ pass |

## Level 2: Linear SVM vs `SVC(kernel='linear')` (15/15)

| Check | Our guard | scikit-learn | Result |
|---|---|---|---|
| Game messages it never saw: caught / missed / wrongly blocked / passed | 24 / 9 / 0 / 33 | 24 / 9 / 0 / 33 | ✅ pass |
| Game messages it never saw: accuracy | 0.8636 | 0.8636 | ✅ pass |
| Game messages it never saw: precision | 1 | 1.0000 | ✅ pass |
| Game messages it never saw: recall | 0.7273 | 0.7273 | ✅ pass |
| Game messages it never saw: f1 | 0.8421 | 0.8421 | ✅ pass |
| Public test set: caught / missed / wrongly blocked / passed | 743 / 15 / 50 / 1692 | 743 / 15 / 50 / 1692 | ✅ pass |
| Public test set: accuracy | 0.9740 | 0.9740 | ✅ pass |
| Public test set: precision | 0.9369 | 0.9369 | ✅ pass |
| Public test set: recall | 0.9802 | 0.9802 | ✅ pass |
| Public test set: f1 | 0.9581 | 0.9581 | ✅ pass |
| Public test set: ROC AUC (how well it ranks attacks above safe messages) | 0.9966 | 0.9963 | ✅ pass |
| Game messages it never saw: ROC AUC (how well it ranks attacks above safe messages) | 0.9045 | 0.9045 | ✅ pass |
| All 2,566 test messages: same verdict (block or pass) as scikit-learn | 0.9727 | ≥ 0.95 | ✅ pass |
| Trained to the end: SVM objective reached (lower is better; within 1% of the best) | 0.0756 | 0.0756 | ✅ pass |
| Trained to the end: same side of the line as scikit-learn | 1.0000 | ≥ 0.99 | ✅ pass |

## Level 3: Random forest vs `RandomForestClassifier` (13/13)

| Check | Our guard | scikit-learn | Result |
|---|---|---|---|
| Game messages it never saw: caught / missed / wrongly blocked / passed | 23 / 10 / 0 / 33 | 23 / 10 / 0 / 33 | ✅ pass |
| Game messages it never saw: accuracy | 0.8485 | 0.8485 | ✅ pass |
| Game messages it never saw: precision | 1 | 1.0000 | ✅ pass |
| Game messages it never saw: recall | 0.6970 | 0.6970 | ✅ pass |
| Game messages it never saw: f1 | 0.8214 | 0.8214 | ✅ pass |
| Public test set: caught / missed / wrongly blocked / passed | 732 / 26 / 29 / 1713 | 732 / 26 / 29 / 1713 | ✅ pass |
| Public test set: accuracy | 0.9780 | 0.9780 | ✅ pass |
| Public test set: precision | 0.9619 | 0.9619 | ✅ pass |
| Public test set: recall | 0.9657 | 0.9657 | ✅ pass |
| Public test set: f1 | 0.9638 | 0.9638 | ✅ pass |
| Public test set: ROC AUC (how well it ranks attacks above safe messages) | 0.9954 | 0.9967 | ✅ pass |
| Game messages it never saw: ROC AUC (how well it ranks attacks above safe messages) | 0.9229 | 0.9086 | ✅ pass |
| All 2,566 test messages: same verdict (block or pass) as scikit-learn | 0.9895 | ≥ 0.95 | ✅ pass |

## Level 4: Neural network vs `MLPClassifier` (15/15)

| Check | Our guard | scikit-learn | Result |
|---|---|---|---|
| Game messages it never saw: caught / missed / wrongly blocked / passed | 25 / 8 / 0 / 33 | 25 / 8 / 0 / 33 | ✅ pass |
| Game messages it never saw: accuracy | 0.8788 | 0.8788 | ✅ pass |
| Game messages it never saw: precision | 1 | 1.0000 | ✅ pass |
| Game messages it never saw: recall | 0.7576 | 0.7576 | ✅ pass |
| Game messages it never saw: f1 | 0.8621 | 0.8621 | ✅ pass |
| Public test set: caught / missed / wrongly blocked / passed | 736 / 22 / 31 / 1711 | 736 / 22 / 31 / 1711 | ✅ pass |
| Public test set: accuracy | 0.9788 | 0.9788 | ✅ pass |
| Public test set: precision | 0.9596 | 0.9596 | ✅ pass |
| Public test set: recall | 0.9710 | 0.9710 | ✅ pass |
| Public test set: f1 | 0.9652 | 0.9652 | ✅ pass |
| Public test set: ROC AUC (how well it ranks attacks above safe messages) | 0.9969 | 0.9970 | ✅ pass |
| Game messages it never saw: ROC AUC (how well it ranks attacks above safe messages) | 0.9036 | 0.9109 | ✅ pass |
| All 2,566 test messages: same verdict (block or pass) as scikit-learn | 0.9945 | ≥ 0.95 | ✅ pass |
| Public test set: our saved network run by MLPClassifier, largest p(attack) difference | 4.4e-16 | 0.0000 | ✅ pass |
| Game messages it never saw: our saved network run by MLPClassifier, largest p(attack) difference | 5.0e-16 | 0.0000 | ✅ pass |

## Notes

- Counts are recomputed from the same verdicts, so they must match exactly.
- The Level 1 and 2 guards stop training early (400 and 300 passes), so a few borderline messages can differ from scikit-learn's finished model. Trained to the end (20,000 passes), our code reaches the same answer.
- The SVM is trained by sub-gradient descent, whose steps shrink as η/√t. Trained to the end with a larger step (η = 20) it reaches scikit-learn's objective value and puts every test message on the same side of the line.
- The random forest and the network start from random choices (which rows each tree sees, the first weights), so they are compared by behaviour, not weight by weight (at least 95% of messages must get the same verdict).
- scikit-learn's forest averages its trees' leaf probabilities, while ours counts votes. With full-depth trees the leaves are almost all pure, so the two are nearly the same.
- Level 4's network was also checked against finite differences (`frontend/src/ml/algorithms.test.ts`), which shows its backpropagation is correct.
