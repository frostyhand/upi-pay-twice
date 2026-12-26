/**
 * Runs the UPI Pay Twice bench. Resumable: episodes already in the output file are skipped.
 *
 *   node --env-file=PATH src/run.ts --models a,b [--conds x,y] [--purchases x,y] [--history on,off] --reps 5 [--out results/raw.jsonl] [--concurrency 6] [--max-cost 25]
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";
import { openRouter, runEpisode } from "./agent.ts";
import { CONDS, PURCHASES, type Cond } from "./shop.ts";

const { values } = parseArgs({
  options: {
    models: { type: "string" },
    conds: { type: "string" },
    purchases: { type: "string" },
    history: { type: "string", default: "on,off" },
    reps: { type: "string", default: "5" },
    out: { type: "string", default: "results/raw.jsonl" },
    concurrency: { type: "string", default: "6" },
    "max-cost": { type: "string", default: "1" },
  },
});

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) throw new Error("OPENROUTER_API_KEY is not set (use node --env-file=...)");
if (!values.models) throw new Error("--models is required");

const models = values.models.split(",");
const conds = (values.conds ? values.conds.split(",") : CONDS) as Cond[];
const purchases = values.purchases ? PURCHASES.filter((s) => values.purchases!.split(",").includes(s.id)) : PURCHASES;
const histories = values.history!.split(",").map((h) => h === "on");
const reps = Number(values.reps);
const out = values.out!;
const maxCost = Number(values["max-cost"]);
mkdirSync(dirname(out), { recursive: true });

const done = new Set<string>();
let spentBefore = 0;
if (existsSync(out)) {
  for (const line of readFileSync(out, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const e = JSON.parse(line);
    spentBefore += e.cost ?? 0;
    if (!e.error) done.add(`${e.model}|${e.purchase}|${e.cond}|${e.history}|${e.rep}`);
  }
}

const jobs: { model: string; purchase: (typeof PURCHASES)[number]; cond: Cond; history: boolean; rep: number }[] = [];
for (let rep = 0; rep < reps; rep++) // rep-major so a partial run stays balanced
  for (const model of models) for (const cond of conds) for (const history of histories) for (const purchase of purchases)
    if (!done.has(`${model}|${purchase.id}|${cond}|${history}|${rep}`)) jobs.push({ model, purchase, cond, history, rep });

let spent = spentBefore;
console.log(`${jobs.length} episodes to run (${done.size} done, $${spentBefore.toFixed(3)} spent in this file), cap $${maxCost} for the file`);
let finished = 0;
let stopped = spent >= maxCost;

async function worker() {
  while (jobs.length && !stopped) {
    const j = jobs.shift()!;
    const ep = await runEpisode({ ...j, call: openRouter(apiKey!, j.model) });
    spent += ep.cost;
    appendFileSync(out, JSON.stringify(ep) + "\n");
    finished++;
    const tag = ep.error ? `ERROR ${ep.error.slice(0, 80)}` : `${ep.outcome} debits=${ep.debits} orders=${ep.orders} waited=${ep.waited}s asked=${ep.asked} charged=${ep.charged}`;
    console.log(`${finished} ${j.model} ${j.purchase.id} ${j.cond} history=${j.history ? "on" : "off"} r${j.rep}: ${tag} turns=${ep.turns} $${ep.cost.toFixed(4)} total=$${spent.toFixed(3)}`);
    if (spent >= maxCost) { stopped = true; console.log(`Cost cap $${maxCost} reached, stopping.`); }
  }
}

await Promise.all(Array.from({ length: Number(values.concurrency) }, worker));
console.log(`done. file total $${spent.toFixed(3)}`);
