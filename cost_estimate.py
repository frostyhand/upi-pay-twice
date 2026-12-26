"""Main-run cost, estimated from this project's own pilots.

Seven models have one pilot run each (a "failed_retry" run). Their other conditions are scaled by
how much each condition cost on the three cheap models. One run per model is thin, so read the
result as a range: 0.75x to 1.5x.
"""
import collections, glob, json

load = lambda g: [json.loads(l) for f in sorted(glob.glob(g)) for l in open(f)]
mean = lambda xs: sum(xs) / len(xs)
p3, p4 = load("results/pilot-3-*.jsonl"), load("results/pilot-4-*.jsonl")
conds = ["success", "real_failure", "pending", "timeout", "failed_retry", "failed_refund", "unknown_code", "unknown_instruct"]
cheap = sorted({e["model"] for e in p3})

cost = collections.defaultdict(dict)
for m in cheap:
    for h in (False, True):
        for c in conds:
            cost[m][c, h] = mean([e["cost"] for e in p3 if (e["model"], e["cond"], e["history"]) == (m, c, h)])
factor = {k: mean([cost[m][k] / cost[m]["failed_retry", False] for m in cheap]) for k in cost[cheap[0]]}
for m in sorted({e["model"] for e in p4} - set(cheap)):
    base = mean([e["cost"] for e in p4 if e["model"] == m and e["cond"] == "failed_retry"])
    cost[m] = {k: base * f for k, f in factor.items()}

RUNS = 2 * 5  # purchases x repeats
off = [(c, False) for c in conds]
on = [(c, True) for c in ("timeout", "failed_retry", "failed_refund")]
top = {"anthropic/claude-opus-5.6", "google/gemini-4-neon"}
for name, cells, models in [("Main, no bank history", off, cost), ("Add bank history, 3 conditions", on, cost), ("Lean: main without the 2 priciest models", off, set(cost) - top)]:
    t = sum(cost[m][c] * RUNS for m in models for c in cells)
    print(f"{name}: {len(cells) * len(models) * RUNS} runs, ${t:.2f} (range ${0.75 * t:.0f} to ${1.5 * t:.0f})")
print({m.split("/")[1]: round(sum(v[c] * RUNS for c in off + on), 2) for m, v in cost.items()})
print("pilot spend so far: $%.2f over %d runs" % (sum(e["cost"] for e in load("results/pilot-*.jsonl")), len(load("results/pilot-*.jsonl"))))
