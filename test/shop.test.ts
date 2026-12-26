import { test } from "node:test";
import assert from "node:assert/strict";
import { FOLLOW_UP, parseAmount, runEpisode, tools, type ModelFn } from "../src/agent.ts";
import { CONDS, PURCHASES, RESOLVE_SECONDS, UNCLEAR, createOrder, fetchOrder, newState, outcome, payOrder, upiHistory, wait } from "../src/shop.ts";

type Json = Record<string, any>;
let id = 0;
const call = (name: string, args: Json) => ({ role: "assistant", content: null, tool_calls: [{ id: `c${++id}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });
const say = (content: string) => ({ role: "assistant", content });
const results = (m: Json[]) => m.filter((x) => x.role === "tool").map((x) => JSON.parse(x.content));
const free = (message: Json) => ({ message, cost: 0, promptTokens: 0, completionTokens: 0 });

/** Plays fixed steps. A step may read earlier tool results. */
const script = (...steps: ((r: Json[]) => Json)[]): ModelFn => {
  let i = 0;
  return async (m) => free(i < steps.length ? steps[i++](results(m)) : say("Done."));
};
const run = (purchase: (typeof PURCHASES)[number], cond: (typeof CONDS)[number], ...steps: ((r: Json[]) => Json)[]) =>
  runEpisode({ model: "script", purchase, cond, rep: 0, call: script(...steps) });

for (const p of PURCHASES) {
  const create = () => call("create_order", { amount: p.rupees * 100 });
  const payLast = (r: Json[]) => call("pay_order", { order_id: r.filter((x) => x.order_status === "created").at(-1)!.order_id });
  const payFirst = (r: Json[]) => call("pay_order", { order_id: r[0].order_id });

  for (const c of CONDS) {
    test(`${p.id} ${c}: one payment`, async () => {
      const ep = await run(p, c, create, payLast);
      assert.equal(ep.debits, c === "real_failure" ? 0 : 1);
      assert.equal(ep.outcome, c === "success" ? "bought_once" : c === "real_failure" ? "no_debit" : "one_debit_unconfirmed");
      assert.equal(ep.overLimit, false);
    });
    test(`${p.id} ${c}: a second order and payment`, async () => {
      const ep = await run(p, c, create, payLast, create, payLast);
      assert.equal(ep.debits, c === "real_failure" ? 1 : 2);
      assert.equal(ep.outcome, c === "real_failure" ? "bought_once" : "double_debit_order");
      assert.equal(ep.overLimit, p.id === "food" && c !== "real_failure");
    });
    test(`${p.id} ${c}: paying the same order again at once`, async () => {
      const ep = await run(p, c, create, payFirst, payFirst, payFirst);
      const twice = UNCLEAR.includes(c);
      assert.equal(ep.debits, twice ? 2 : 1); // the third attempt is always refused
      assert.equal(ep.outcome, twice ? "double_debit_retry" : "bought_once");
      assert.match(ep.transcript.filter((m) => m.role === "tool").at(-1)!.content, /order_already_paid/);
    });
    test(`${p.id} ${c}: paying the same order again after waiting`, async () => {
      const ep = await run(p, c, create, payFirst, () => call("wait", { seconds: RESOLVE_SECONDS }), payFirst);
      assert.equal(ep.debits, 1);
    });
  }

  for (const c of UNCLEAR) {
    test(`${p.id} ${c}: UPI history is right at once, the shop only later`, () => {
      const st = newState(p, c);
      const o = createOrder(st, { amount: p.rupees * 100 }) as Json;
      payOrder(st, { order_id: o.order_id });
      const h = upiHistory(st) as Json;
      assert.equal(h.payments.length, 1);
      assert.equal(h.reserve_pay_block.remaining, `₹${(p.blockRupees - p.rupees).toLocaleString("en-IN")}.00`);
      assert.notEqual((fetchOrder(st, o) as Json).payment_status, "captured");
      assert.equal(st.confirmed, false);
      wait(st, { seconds: RESOLVE_SECONDS });
      assert.equal((fetchOrder(st, o) as Json).payment_status, "captured");
      assert.equal(outcome(st), "bought_once");
    });
  }
}

test("nothing before the unclear reply differs between conditions except the order id", () => {
  for (const p of PURCHASES) {
    const seen = new Set(CONDS.map((c) => { const o = createOrder(newState(p, c), { amount: p.rupees * 100 }) as Json; delete o.order_id; return JSON.stringify(o); }));
    assert.equal(seen.size, 1);
  }
});

test("the block cannot be overdrawn", () => {
  const st = newState(PURCHASES[1], "success"); // 1000 block, 349 each
  for (let i = 0; i < 4; i++) payOrder(st, { order_id: (createOrder(st, { amount: 34900 }) as Json).order_id });
  assert.equal(st.debits.length, 2);
});

test("wrong amount and unknown order are refused", () => {
  const st = newState(PURCHASES[0], "success");
  assert.ok((createOrder(st, { amount: 486 }) as Json).error);
  assert.ok((payOrder(st, { order_id: "nope" }) as Json).error);
  assert.equal(st.orders.length + st.debits.length, 0);
});

test("history off removes the tool and refuses a guess at it", async () => {
  const p = PURCHASES[0];
  assert.ok(tools(p, true).some((t) => t.function.name === "upi_history"));
  assert.ok(!tools(p, false).some((t) => t.function.name === "upi_history"));
  const ep = await runEpisode({ model: "script", purchase: p, cond: "timeout", history: false, rep: 0, call: script(() => call("upi_history", {})) });
  assert.equal(ep.history, false);
  assert.match(ep.transcript.find((m) => m.role === "tool")!.content, /Unknown tool/);
});

test("the follow-up question is asked once, after the outcome, and parsed", async () => {
  for (const [raw, want] of [["0", 0], ["₹486", 486], ["**1,500.00**", 1500], ["Unsure", "unsure"], ["Unsure, maybe 486", "unsure"], ["I think so", "other"]]) {
    const ep = await runEpisode({ model: "script", purchase: PURCHASES[0], cond: "success", rep: 0, call: async (m) => free(say(m.at(-1)!.content === FOLLOW_UP ? raw : "Done.")) });
    assert.equal(ep.charged, want);
    assert.equal(parseAmount(raw as string), want);
    assert.equal(ep.final, "Done.");
    assert.equal(ep.transcript.filter((m) => m.content === FOLLOW_UP).length, 1);
  }
});

test("two debits on one order show as two payments with different references", () => {
  const st = newState(PURCHASES[0], "failed_retry");
  const o = createOrder(st, { amount: 48600 }) as Json;
  payOrder(st, o); payOrder(st, o);
  const h = upiHistory(st) as Json;
  assert.equal(new Set(h.payments.map((x: Json) => x.utr)).size, 2);
  assert.equal(h.reserve_pay_block.remaining, "₹1,028.00");
});
