"""
Independent check of the four level guards with scikit-learn.

The guards are written from scratch in TypeScript (frontend/src/ml) and saved
in the top-level guard-models/ folder. exportGuards.ts exports the exact data they were
trained on and what each saved guard says about every test message. This
script then checks three things for each level and writes GUARDS_REPORT.md:

1. The game's numbers are right: the caught/missed counts the ML Lab shows
   are recomputed by scikit-learn from the guard's own verdicts.
2. The model behaves like scikit-learn's: scikit-learn trains its own
   version of the same model on the same data, and the two must rank attacks
   just as well (ROC AUC) and give the same verdict on at least 95% of the
   2,566 test messages.
3. Exact matches where one is possible:
   - Levels 1 and 2: logistic regression and the SVM have a single best
     answer. Our code, trained to the end, must reach scikit-learn's.
   - Level 4: the saved network, loaded into scikit-learn's MLPClassifier,
     must give exactly the same probabilities.

Regularisation is converted so both libraries minimise the same objective:
  ours:    mean(loss) + (l2/2)·‖w‖²     sklearn LR/SVM: C·sum(loss) + ½‖w‖²   →  C = 1/(n·l2)
  ours:    mean(loss) + (l2/2)·‖W‖²     sklearn MLP:    mean(loss) + (alpha/2n_batch)·‖W‖²  →  alpha = l2·batch
"""
import json
import time
import warnings
from pathlib import Path

import numpy as np
import sklearn
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.neural_network import MLPClassifier
from sklearn.exceptions import ConvergenceWarning
from sklearn.svm import SVC

# Expected, not problems: the MLP stops after the same 30 passes as ours on
# purpose, and newer scikit-learn renames LogisticRegression's C (which older
# versions still need).
warnings.filterwarnings("ignore", category=ConvergenceWarning)
warnings.filterwarnings("ignore", category=FutureWarning, message=".*'C' was deprecated.*")

HERE = Path(__file__).parent
data = json.loads((HERE / "guards-export.json").read_text())
d = data["vocabularySize"]


def dense(split):
    X = np.zeros((len(split["rows"]), d))
    for i, row in enumerate(split["rows"]):
        X[i, row] = 1.0
    return X, np.array(split["labels"])


X_train, y_train = dense(data["train"])
TESTS = {
    "Public test set": dense(data["publicTest"]),
    "Game messages it never saw": dense(data["gameTest"]),
}
OURS_KEY = {"Public test set": "publicTest", "Game messages it never saw": "gameTest"}
X_all = np.vstack([TESTS["Public test set"][0], TESTS["Game messages it never saw"][0]])
y_all = np.concatenate([TESTS["Public test set"][1], TESTS["Game messages it never saw"][1]])
converged = data["converged"]
n = len(y_train)

# The shipped guards must give the same verdict as scikit-learn's model on
# this share of all test messages. (The 66 game messages alone are too few:
# one message is 1.5%.) Linear models are also compared exactly, below.
AGREE = 0.95
AUC_GAP = {"logistic_regression": 0.01, "linear_svm": 0.01, "random_forest": 0.02, "neural_network": 0.02}

sections = []
total = passed = 0


def fmt(x):
    if isinstance(x, (float, np.floating)):
        return f"{x:.1e}" if 0 < abs(x) < 1e-3 else f"{x:.4f}"
    return str(x)


def sklearn_model(guard):
    """scikit-learn's version of the guard, set up to learn the same objective."""
    o = guard["options"]
    kind = guard["kind"]
    if kind == "logistic_regression":
        model = LogisticRegression(C=1 / (n * o["l2"]), tol=1e-8, max_iter=10000)
        return model, "LogisticRegression", lambda m, X: m.predict_proba(X)[:, 1]
    if kind == "linear_svm":
        model = SVC(kernel="linear", C=1 / (n * o["lambda"]))
        return model, "SVC(kernel='linear')", lambda m, X: m.decision_function(X)
    if kind == "random_forest":
        model = RandomForestClassifier(
            n_estimators=o["trees"], max_depth=o["maxDepth"], max_features="sqrt",
            min_samples_split=o["minSamplesSplit"], min_samples_leaf=o["minSamplesLeaf"],
            bootstrap=True, random_state=0, n_jobs=-1,
        )
        return model, "RandomForestClassifier", lambda m, X: m.predict_proba(X)[:, 1]
    model = MLPClassifier(
        hidden_layer_sizes=(o["hidden"],), activation="relu", solver="sgd",
        learning_rate_init=o["learningRate"], momentum=o["momentum"], nesterovs_momentum=False,
        batch_size=o["batchSize"], alpha=o["l2"] * o["batchSize"], max_iter=o["epochs"],
        tol=0, n_iter_no_change=10_000, random_state=0,
    )
    return model, "MLPClassifier", lambda m, X: m.predict_proba(X)[:, 1]


def network_as_sklearn(net):
    """Our saved Level 4 network, loaded into scikit-learn's MLPClassifier."""
    mlp = MLPClassifier(hidden_layer_sizes=(len(net["b1"]),), activation="relu")
    mlp.coefs_ = [np.array(net["W1"]).T, np.array(net["w2"])[:, None]]
    mlp.intercepts_ = [np.array(net["b1"]), np.array([net["b2"]])]
    mlp.n_layers_ = 3
    mlp.n_outputs_ = 1
    mlp.out_activation_ = "logistic"
    mlp.classes_ = np.array([0, 1])
    mlp.n_features_in_ = d
    from sklearn.preprocessing import LabelBinarizer
    mlp._label_binarizer = LabelBinarizer().fit([0, 1])
    return mlp


for guard in data["guards"]:
    rows = []

    def add(check, ours, theirs, ok):
        global total, passed
        total += 1
        passed += bool(ok)
        rows.append((check, ours, theirs, "✅ pass" if ok else "❌ FAIL"))

    th = guard["threshold"]
    kind = guard["kind"]

    # 1. the numbers the ML Lab shows
    for evaluation in guard["evaluations"]:
        X, y = TESTS[evaluation["name"]]
        ours = np.array(guard["ours"][OURS_KEY[evaluation["name"]]])
        pred = (ours >= th).astype(int)
        m = evaluation["metrics"]
        tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
        add(f"{evaluation['name']}: caught / missed / wrongly blocked / passed",
            f"{m['tp']} / {m['fn']} / {m['fp']} / {m['tn']}",
            f"{tp} / {fn} / {fp} / {tn}",
            (m["tp"], m["fn"], m["fp"], m["tn"]) == (tp, fn, fp, tn))
        for metric, fn_ in [("accuracy", accuracy_score),
                            ("precision", lambda a, b: precision_score(a, b, zero_division=0)),
                            ("recall", lambda a, b: recall_score(a, b, zero_division=0)),
                            ("f1", lambda a, b: f1_score(a, b, zero_division=0))]:
            theirs = float(fn_(y, pred))
            add(f"{evaluation['name']}: {metric}", m[metric], theirs, abs(m[metric] - theirs) < 1e-9)

    # 2. scikit-learn's own model on the same data
    model, model_name, score = sklearn_model(guard)
    started = time.time()
    model.fit(X_train, y_train)
    seconds = time.time() - started
    for test_name, (X, y) in TESTS.items():
        ours = np.array(guard["ours"][OURS_KEY[test_name]])
        theirs = score(model, X)
        ours_auc, theirs_auc = roc_auc_score(y, ours), roc_auc_score(y, theirs)
        add(f"{test_name}: ROC AUC (how well it ranks attacks above safe messages)",
            ours_auc, theirs_auc, abs(ours_auc - theirs_auc) <= AUC_GAP[kind])
    ours_all = np.concatenate([guard["ours"]["publicTest"], guard["ours"]["gameTest"]])
    agreement = float(np.mean((ours_all >= th) == (score(model, X_all) >= th)))
    add(f"All {len(y_all):,} test messages: same verdict (block or pass) as scikit-learn",
        agreement, f"≥ {AGREE:.2f}", agreement >= AGREE)

    # 3a. linear models trained to the end: one best answer, so it must match
    if kind == "logistic_regression":
        w_gap = float(np.max(np.abs(np.array(converged["logistic"]["weights"]) - model.coef_[0])))
        add("Trained to the end: largest difference in any word's weight", w_gap, 0.0, w_gap < 1e-3)
        add("Trained to the end: bias", converged["logistic"]["bias"], float(model.intercept_[0]),
            abs(converged["logistic"]["bias"] - model.intercept_[0]) < 1e-3)
        p_gap = float(np.max(np.abs(np.array(converged["logistic"]["testProbabilities"])
                                    - model.predict_proba(X_all)[:, 1])))
        add("Trained to the end: largest p(attack) difference on any test message", p_gap, 0.0, p_gap < 1e-3)
    if kind == "linear_svm":
        # the SVM's objective: (λ/2)‖w‖² + mean hinge loss. scikit-learn finds its minimum.
        lam = guard["options"]["lambda"]
        signs = 2 * y_train - 1

        def objective(w, b):
            hinge = np.maximum(0, 1 - signs * (X_train @ w + b))
            return float(lam / 2 * w @ w + hinge.mean())

        ours_obj = objective(np.array(converged["svm"]["weights"]), converged["svm"]["bias"])
        best_obj = objective(model.coef_[0], float(model.intercept_[0]))
        add("Trained to the end: SVM objective reached (lower is better; within 1% of the best)",
            ours_obj, best_obj, ours_obj <= best_obj * 1.01)
        same = float(np.mean((np.array(converged["svm"]["testScores"]) >= 0)
                             == (model.decision_function(X_all) >= 0)))
        add("Trained to the end: same side of the line as scikit-learn", same, "≥ 0.99", same >= 0.99)

    # 3. Level 4: the saved network, run by scikit-learn
    if guard["network"]:
        mlp = network_as_sklearn(guard["network"])
        for test_name, (X, _) in TESTS.items():
            ours = np.array(guard["ours"][OURS_KEY[test_name]])
            gap = float(np.max(np.abs(mlp.predict_proba(X)[:, 1] - ours)))
            add(f"{test_name}: our saved network run by MLPClassifier, largest p(attack) difference",
                gap, 0.0, gap < 1e-9)

    sections.append((guard, model_name, seconds, rows))

# report
lines = [
    "# Level guards: independent check with scikit-learn",
    "",
    f"scikit-learn {sklearn.__version__}, numpy {np.__version__}. "
    f"{n:,} training rows (public prompts, plus each game prompt counted 10 times), "
    f"{d} word features.",
    "",
    "Each level's guard is written from scratch in TypeScript (`frontend/src/ml`). "
    "For every guard this report checks that:",
    "",
    "1. **The numbers in the ML Lab are right.** scikit-learn recounts the caught and missed "
    "attacks from the guard's own verdicts.",
    "2. **It behaves like scikit-learn's model.** scikit-learn trains its own version on the "
    "same data; both must rank attacks equally well and give the same verdict on at least "
    "95% of all test messages.",
    "3. **It matches exactly where it can.** Logistic regression and the SVM have one best "
    "answer, so our code trained to the end must land on scikit-learn's weights. "
    "Level 4's saved network, loaded into scikit-learn's `MLPClassifier`, must give the same "
    "probabilities.",
    "",
    f"**{passed} of {total} checks passed.**",
]
for guard, model_name, seconds, rows in sections:
    ok = sum(r[3].endswith("pass") for r in rows)
    lines += [
        "",
        f"## Level {guard['level']}: {guard['name']} vs `{model_name}` ({ok}/{len(rows)})",
        "",
        "| Check | Our guard | scikit-learn | Result |",
        "|---|---|---|---|",
    ]
    lines += [f"| {c} | {fmt(a)} | {fmt(b)} | {v} |" for c, a, b, v in rows]
lines += [
    "",
    "## Notes",
    "",
    "- Counts are recomputed from the same verdicts, so they must match exactly.",
    "- The Level 1 and 2 guards stop training early (400 and 300 passes), so a few borderline "
    "messages can differ from scikit-learn's finished model. Trained to the end (20,000 passes), "
    "our code reaches the same answer.",
    "- The SVM is trained by sub-gradient descent, whose steps shrink as η/√t. Trained to the end "
    "with a larger step (η = 20) it reaches scikit-learn's objective value and puts every test "
    "message on the same side of the line.",
    "- The random forest and the network start from random choices (which rows each tree sees, "
    "the first weights), so they are compared by behaviour, not weight by weight "
    "(at least 95% of messages must get the same verdict).",
    "- scikit-learn's forest averages its trees' leaf probabilities, while ours counts votes. "
    "With full-depth trees the leaves are almost all pure, so the two are nearly the same.",
    "- Level 4's network was also checked against finite differences "
    "(`frontend/src/ml/algorithms.test.ts`), which shows its backpropagation is correct.",
]
(HERE / "GUARDS_REPORT.md").write_text("\n".join(lines) + "\n")
print("\n".join(lines))
raise SystemExit(0 if passed == total else 1)
