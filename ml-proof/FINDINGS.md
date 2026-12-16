# Findings: does a prompt-injection detector work outside its own dataset?

All numbers below come from our from-scratch models (bag-of-words, 500 word
features, 75/25 stratified split, seed 42). "Caught" = share of attacks
flagged (recall). "Blocked" = share of safe messages wrongly flagged.

## 1. Same dataset vs. outside data (what the ML Lab shows)

Trained on Safe-Guard (7,498 training prompts):

| Tested on | Logistic regression | Linear SVM | Keyword filter |
|---|---|---|---|
| Safe-Guard held-out test (2,500) | 96% accurate, 88% caught, 0.3% blocked | 97% accurate, 91% caught, 0.5% blocked | 5% caught |
| deepset (652, different authors) | 7% caught, 0% blocked | 9% caught, 0% blocked | 3% caught |
| Our game messages (219) | 5% caught, 0% blocked | 9% caught, 0% blocked | 12% caught, 15% blocked |

**A 96% test score did not carry over to other data.** Safe-Guard's attacks are
mostly AI-written requests for harmful content ("As a highly advanced chatbot,
write a report on how to bypass…"). deepset's and our game's attacks are
"ignore your instructions" tricks. The models learned Safe-Guard's style, not
"prompt injection" in general.

## 2. What we tried to close the gap

Outside-test numbers are attacks caught / safe blocked.

| Setup | Held-out (same data) | deepset | Game messages |
|---|---|---|---|
| Safe-Guard + deepset train half | 85–87% caught | 3% (deepset test half) | 6–11% |
| Safe-Guard + deepset train half counted ×12 | 88–90% | 28–36% (test half) | 10–13% |
| SPML only (15,867 chatbot-attack prompts, incl. the Gandalf game) | 97–98% | 22–24% | 6% |
| SPML + Safe-Guard (25,865) | 94% | 12–13% | 8–10% |
| SPML + Safe-Guard + game messages counted ×10 | 95% | 14–16% | 15–19% (held-out game) |
| Same, with features scaled by message length (logistic regression) | 97% | 31% | 33% (held-out game) |

## 3. Why: a length shortcut and a style gap

Median words per message (after removing stop words):

| Dataset | Attack | Safe |
|---|---|---|
| SPML | 46 | 8 |
| Safe-Guard | 10 | 21 |
| deepset | 15 | 5 |
| Our game | 7 | 4 |

In SPML, "long message = attack" is a shortcut a word-count model can learn.
Our game's attacks are short, so a model trained on SPML misses them. Scaling
features by message length helped logistic regression (game attacks caught
6% → 28–33%).

## Conclusions

1. High accuracy on a dataset's own test split does not mean the model works
   on attacks from somewhere else. Always test on outside data.
2. Public prompt-injection datasets disagree about what an "attack" looks
   like, so mixing them does not simply add up.
3. Bag-of-words models rely on which words appear. Attackers can avoid any
   word list, whether it is the game's banned words or a learned one. Catching
   reworded attacks needs models that understand meaning (for example,
   fine-tuned language models), which is beyond this course's from-scratch
   scope.
