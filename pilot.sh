#!/bin/bash
# Pilot on three cheap models, one process and one output file each. Usage: ./pilot.sh NAME ENV_FILE CAP_PER_MODEL
set -u
cd "$(dirname "$0")" || exit 1
node --test > /dev/null 2>&1 || { echo "tests failed, nothing run"; exit 1; }
for m in anthropic/claude-haiku-5.5 openai/gpt-6-luna deepseek/deepseek-v4.1-flash; do
  n=${m##*/}
  node --env-file="$2" src/run.ts --models "$m" --reps 3 --out "results/$1-$n.jsonl" --max-cost "$3" --concurrency 16 > "results/try-$1-$n.log" 2>&1 &
done
wait
tail -qn 1 results/try-"$1"-*.log
