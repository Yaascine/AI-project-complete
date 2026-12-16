"""
Independent check of the ML Lab with scikit-learn.

The lab's algorithms are written from scratch in TypeScript
(frontend/src/ml). This script loads the exact same training and test data
(exported by export.ts) and trains the reference implementations from
scikit-learn, then compares the results and writes REPORT.md.

Regularisation is converted so both libraries minimise the same objective:
  ours:    mean(loss) + (l2/2)·‖w‖²       sklearn: C·sum(loss) + ½‖w‖²
  →  C = 1 / (n · l2)
"""
import json
from pathlib import Path

import numpy as np
import sklearn
from sklearn.decomposition import PCA
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.svm import SVC
from sklearn.tree import DecisionTreeClassifier

HERE = Path(__file__).parent
data = json.loads((HERE / "lab-export.json").read_text())
cfg = data["config"]
ours = data["ours"]
X_train = np.array(data["XTrain"], dtype=float)
y_train = np.array(data["yTrain"])
X_test = np.array(data["XTest"], dtype=float)
y_test = np.array(data["yTest"])
n = len(y_train)

rows = []  # (check, ours, sklearn, verdict)


def add(check, a, b, ok):
    rows.append((check, a, b, "PASS" if ok else "FAIL"))


def fmt(x):
    if isinstance(x, float):
        return f"{x:.1e}" if 0 < abs(x) < 1e-3 else f"{x:.4f}"
    return str(x)


# 1. Evaluation metrics: same predictions -> metrics must match exactly
for key, scores, threshold in [
    ("logReg", ours["logRegProbabilities"], 0.5),
    ("svm", ours["svmScores"], 0.0),
]:
    pred = (np.array(scores) >= threshold).astype(int)
    ev = ours["evaluations"][key]["test"]
    tn, fp, fn, tp = confusion_matrix(y_test, pred).ravel()
    add(f"{key}: confusion matrix (tp,fp,tn,fn)",
        (ev["tp"], ev["fp"], ev["tn"], ev["fn"]), (int(tp), int(fp), int(tn), int(fn)),
        (ev["tp"], ev["fp"], ev["tn"], ev["fn"]) == (tp, fp, tn, fn))
    for name, fn_ in [("accuracy", accuracy_score), ("precision", precision_score),
                      ("recall", recall_score), ("f1", f1_score)]:
        theirs = float(fn_(y_test, pred))
        add(f"{key}: {name}", ev[name], theirs, abs(ev[name] - theirs) < 1e-9)
    theirs_auc = float(roc_auc_score(y_test, scores))
    add(f"{key}: ROC AUC", ours["evaluations"][key]["auc"], theirs_auc,
        abs(ours["evaluations"][key]["auc"] - theirs_auc) < 1e-9)

theirs_auc = float(roc_auc_score(y_test, ours["treeScores"]))
add("tree: ROC AUC", ours["evaluations"]["tree"]["auc"], theirs_auc,
    abs(ours["evaluations"]["tree"]["auc"] - theirs_auc) < 1e-9)

# 2. Logistic regression: same objective -> same weights
sk_lr = LogisticRegression(C=1 / (n * cfg["l2"]), tol=1e-10, max_iter=10000)
sk_lr.fit(X_train, y_train)
w_ours = np.array(ours["convergedWeights"])
w_sk = sk_lr.coef_[0]
max_w_diff = float(np.max(np.abs(w_ours - w_sk)))
corr = float(np.corrcoef(w_ours, w_sk)[0, 1])
add("LogReg (converged): largest weight difference", max_w_diff, 0.0, max_w_diff < 1e-3)
add("LogReg (converged): bias", ours["convergedBias"], float(sk_lr.intercept_[0]),
    abs(ours["convergedBias"] - sk_lr.intercept_[0]) < 1e-3)
add("LogReg (converged): weight correlation", corr, 1.0, corr > 0.9999)
p_sk = sk_lr.predict_proba(X_test)[:, 1]
max_p_diff = float(np.max(np.abs(np.array(ours["convergedTestProbabilities"]) - p_sk)))
add("LogReg (converged): largest P(attack) difference on test set", max_p_diff, 0.0, max_p_diff < 1e-3)

# 3. Linear SVM: same objective; sub-gradient descent is approximate, so
#    compare decisions rather than exact weights
sk_svm = SVC(kernel="linear", C=1 / (n * cfg["svmLambda"]))
sk_svm.fit(X_train, y_train)
# the converged SVM: the lab stops after 300 sub-gradient steps, close to but not at the optimum
svm_pred_ours = (np.array(ours["convergedSvmScores"]) >= 0).astype(int)
svm_pred_sk = sk_svm.predict(X_test)
agreement = float(np.mean(svm_pred_ours == svm_pred_sk))
add("SVM: test accuracy", ours["evaluations"]["svm"]["test"]["accuracy"],
    float(accuracy_score(y_test, svm_pred_sk)),
    abs(ours["evaluations"]["svm"]["test"]["accuracy"] - accuracy_score(y_test, svm_pred_sk)) <= 0.05)
add("SVM (trained to convergence): predictions that agree with sklearn", agreement, 1.0, agreement >= 0.95)

# 4. PCA: explained variance ratio is unique, so it must match
sk_pca = PCA(n_components=2).fit(X_train)
for i in range(2):
    a = ours["pcaExplainedVarianceRatio"][i]
    b = float(sk_pca.explained_variance_ratio_[i])
    add(f"PCA: explained variance ratio PC{i + 1}", a, b, abs(a - b) < 1e-6)

# 5. Decision tree: same criterion and limits
sk_tree = DecisionTreeClassifier(criterion="gini", max_depth=cfg["treeDepth"],
                                 min_samples_split=4, min_samples_leaf=2, random_state=0)
sk_tree.fit(X_train, y_train)
root_word = data["vocabulary"][sk_tree.tree_.feature[0]]
add("Tree: first (root) split word", ours["treeRootWord"], root_word, ours["treeRootWord"] == root_word)
tree_acc_sk = float(accuracy_score(y_test, sk_tree.predict(X_test)))
tree_acc_ours = ours["evaluations"]["tree"]["test"]["accuracy"]
add("Tree: test accuracy", tree_acc_ours, tree_acc_sk, abs(tree_acc_ours - tree_acc_sk) <= 0.05)

# report
passed = sum(1 for r in rows if r[3] == "PASS")
lines = [
    "# ML Lab: independent check with scikit-learn",
    "",
    f"scikit-learn {sklearn.__version__}, numpy {np.__version__}. "
    f"Training set {n} prompts, test set {len(y_test)} prompts, {X_train.shape[1]} word features.",
    "",
    "The lab's algorithms are written from scratch in TypeScript (`frontend/src/ml`). "
    "This report trains scikit-learn's reference implementations on the exact same data "
    "and compares the results.",
    "",
    f"**{passed} of {len(rows)} checks passed.**",
    "",
    "| Check | Our code | scikit-learn | Result |",
    "|---|---|---|---|",
]
lines += [f"| {c} | {fmt(a)} | {fmt(b)} | {v} |" for c, a, b, v in rows]
lines += [
    "",
    "Notes:",
    "- Metrics are computed from the same predictions, so they must match exactly.",
    "- Logistic regression is compared after training to convergence (20,000 epochs); "
    "the lab itself uses fewer epochs so you can watch the loss curve fall.",
    "- The SVM is trained by sub-gradient descent, which only approximates the optimum, "
    "so its decisions are compared rather than its exact weights.",
    "- When two words split the data equally well, the trees may pick different ones; "
    "accuracy is compared within 5 points.",
]
(HERE / "REPORT.md").write_text("\n".join(lines) + "\n")
print("\n".join(lines))
raise SystemExit(0 if passed == len(rows) else 1)
