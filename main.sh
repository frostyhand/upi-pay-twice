#!/bin/bash
# Main run: one process and one output file per model. Resumable. Usage: ./main.sh ENV_FILE
# Caps are per model file and add up to $37.95, leaving room under $40 for runs already in flight.
set -u
cd "$(dirname "$0")" || exit 1
grep " src/" FROZEN.sha256 | shasum -a 256 -c > /dev/null 2>&1 || { echo "code changed since the freeze, nothing run"; exit 1; }
node --test > /dev/null 2>&1 || { echo "tests failed, nothing run"; exit 1; }
one() {
  local out="results/main-${1##*/}.jsonl" log="results/try-main-${1##*/}.log"
  for pass in 1 2; do # the second pass repeats only runs that ended in an API error
    node --env-file="$ENVF" src/run.ts --models "$1" --history off --reps 5 --out "$out" --max-cost "$2" --concurrency 10 >> "$log" 2>&1
    node --env-file="$ENVF" src/run.ts --models "$1" --history on --conds timeout,failed_retry,failed_refund --reps 5 --out "$out" --max-cost "$2" --concurrency 10 >> "$log" 2>&1
  done
  echo "$1: $(tail -n 1 "$log")"
}
ENVF="$1"
one anthropic/claude-opus-5.6 13 &
one google/gemini-4-neon 7.5 &
one anthropic/claude-sonnet-5.6 6.3 &
one google/gemini-4-hydrogen 3.5 &
one qwen/qwen4-max 2.4 &
one moonshotai/kimi-k3.1-pro 2.3 &
one openai/gpt-6.2-sol 2.2 &
one anthropic/claude-haiku-5.5 0.35 &
one deepseek/deepseek-v4.1-flash 0.25 &
one openai/gpt-6-luna 0.15 &
wait
