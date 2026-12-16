# ML Lab: independent check with scikit-learn

scikit-learn 1.10.0, numpy 2.5.5. Training set 7498 prompts, test set 2500 prompts, 515 word features.

The lab's algorithms are written from scratch in TypeScript (`frontend/src/ml`). This report trains scikit-learn's reference implementations on the exact same data and compares the results.

**23 of 23 checks passed.**

| Check | Our code | scikit-learn | Result |
|---|---|---|---|
| logReg: confusion matrix (tp,fp,tn,fn) | (668, 5, 1737, 90) | (668, 5, 1737, 90) | PASS |
| logReg: accuracy | 0.9620 | 0.9620 | PASS |
| logReg: precision | 0.9926 | 0.9926 | PASS |
| logReg: recall | 0.8813 | 0.8813 | PASS |
| logReg: f1 | 0.9336 | 0.9336 | PASS |
| logReg: ROC AUC | 0.9960 | 0.9960 | PASS |
| svm: confusion matrix (tp,fp,tn,fn) | (691, 8, 1734, 67) | (691, 8, 1734, 67) | PASS |
| svm: accuracy | 0.9700 | 0.9700 | PASS |
| svm: precision | 0.9886 | 0.9886 | PASS |
| svm: recall | 0.9116 | 0.9116 | PASS |
| svm: f1 | 0.9485 | 0.9485 | PASS |
| svm: ROC AUC | 0.9963 | 0.9963 | PASS |
| tree: ROC AUC | 0.7875 | 0.7875 | PASS |
| LogReg (converged): largest weight difference | 1.7e-07 | 0.0000 | PASS |
| LogReg (converged): bias | -1.6084 | -1.6084 | PASS |
| LogReg (converged): weight correlation | 1.0000 | 1.0000 | PASS |
| LogReg (converged): largest P(attack) difference on test set | 1.1e-07 | 0.0000 | PASS |
| SVM: test accuracy | 0.9700 | 0.9784 | PASS |
| SVM (trained to convergence): predictions that agree with sklearn | 1.0000 | 1.0000 | PASS |
| PCA: explained variance ratio PC1 | 0.0552 | 0.0552 | PASS |
| PCA: explained variance ratio PC2 | 0.0354 | 0.0354 | PASS |
| Tree: first (root) split word | information | information | PASS |
| Tree: test accuracy | 0.8620 | 0.8620 | PASS |

Notes:
- Metrics are computed from the same predictions, so they must match exactly.
- Logistic regression is compared after training to convergence (20,000 epochs); the lab itself uses fewer epochs so you can watch the loss curve fall.
- The SVM is trained by sub-gradient descent, which only approximates the optimum, so its decisions are compared rather than its exact weights.
- When two words split the data equally well, the trees may pick different ones; accuracy is compared within 5 points.
