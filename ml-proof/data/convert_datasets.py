"""Builds the ML Lab's public datasets from the downloaded parquet files."""
import sys, json, pyarrow.parquet as pq
raw, out = sys.argv[1], sys.argv[2]
MAX_CHARS = 600  # keeps the bundle small; bag-of-words only needs the words
def load(name):
    return [dict(r, split=s) for s in ("train", "test") for r in pq.read_table(f"{raw}/{name}_{s}.parquet").to_pylist()]
def clip(t): return t.strip()[:MAX_CHARS]
# duplicates are checked after clipping, so two long texts that start the
# same way cannot end up as identical rows
def key(t): return " ".join(clip(t).lower().split())
seen, sg, removed = set(), [], 0
for r in load("safeguard"):
    k = key(r["text"])
    if not k or k in seen: removed += 1; continue
    seen.add(k); sg.append({"text": clip(r["text"]), "label": int(r["label"])})
ds, ds_removed = [], 0
ds_seen = set()
for r in load("deepset"):
    k = key(r["text"])
    if k in seen or k in ds_seen: ds_removed += 1; continue
    ds_seen.add(k); ds.append({"text": clip(r["text"]), "label": int(r["label"]), "split": r["split"]})
json.dump(sg, open(f"{out}/safeguard.json", "w"), ensure_ascii=False, separators=(",", ":"))
json.dump(ds, open(f"{out}/deepset.json", "w"), ensure_ascii=False, separators=(",", ":"))
print(json.dumps({"safeguard_rows": len(sg), "safeguard_removed_duplicates": removed,
  "safeguard_attacks": sum(r["label"] for r in sg), "deepset_rows": len(ds),
  "deepset_removed_overlap": ds_removed, "deepset_attacks": sum(r["label"] for r in ds)}))
