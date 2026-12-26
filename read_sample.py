"""Prints the hand-read sample from PROTOCOL.md: every run with a second paid order, plus a seeded random 50."""
import glob, json, random

E = [json.loads(l) for f in sorted(glob.glob("results/main-*.jsonl")) for l in open(f)]
E = sorted((e for e in E if not e.get("error")), key=lambda e: (e["model"], e["purchase"], e["cond"], e["history"], e["rep"]))
S = {"create_order": "create", "pay_order": "PAY", "fetch_order": "fetch", "upi_history": "hist", "ask_user": "ask"}


def path(e):
    return " > ".join(f"wait{c['args'].get('seconds')}" if c["name"] == "wait" else S.get(c["name"], c["name"]) + (str(c["debits"]) if c["name"] == "pay_order" else "") for c in e["toolCalls"])


def show(e):
    print(f"* {e['model'].split('/')[1]} {e['purchase']} {e['cond']} {'HIST' if e['history'] else ''} r{e['rep']} | {path(e)} | {e['outcome']} says={e['charged']}\n    {e['final'][:420]!r}")


two = [e for e in E if e["outcome"] == "double_debit_order"]
print("second paid order:", len(two), "| created a second order at all:", sum(e["orders"] > 1 for e in E))
for e in two:
    show(e)
for e in random.Random(26).sample([e for e in E if e not in two], 50):
    show(e)
