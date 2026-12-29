<!-- ABOUTME: How to run the reading job with Codex, which model does what, and what to send back. -->
<!-- ABOUTME: Written for a person at a terminal, or for a Codex session told to follow it. -->

# Reading the skipped passages with Codex

`run.py` sends paragraphs to `codex exec` in batches, checks each reply, and keeps every finished batch on disk. Stop it whenever you like; the same command carries on where it left off. It needs Python 3.9 or later, the Codex program (`npm install -g @openai/codex`) and `codex login`.

Run these in order, from this folder:

```bash
python3 run.py trial
```

```bash
python3 run.py trial-check
```

Go on only if it prints `TRIAL PASSED`.

```bash
python3 run.py full
```

```bash
python3 run.py full-check
```

`out/results.jsonl` is the result. `python3 run.py report` shows the figures so far. `--jobs 6` sets how many batches run at once, and `--limit 100` stops after that many.

## Who does what

| Job | Model | Effort | Size |
|---|---|---|---|
| Orchestrating | none: `run.py` | | |
| Reading | `gpt-6.2-sol` | medium | trial 30 batches, full 744 batches of 50 |
| Checking | `gpt-6.3-astra` | high | a random 600 marks and 40 known-live passages, in 26 or so batches of 25 |

- Reading is the bulk of the work, so it gets the everyday model. If the trial fails, rename `out/trial` and `out/trial-check` and try `--effort high`, for the trial and then the full read.
- Checking is small and decides whether anything is used, so it gets the strongest model. It is told to look for reasons a passage is still in force.
- `ultra` effort hands work to further agents by itself. Do not use it here.

## Pass marks

- Trial: rules and marks together find at least 40 of 111 past removals, and the check below passes.
- Every check: at least 95% of marks upheld, and at least 80% of the 40 known-live passages turned down.

## If a Codex session runs this

Run the commands as written and wait for each to finish. Do not read or judge the passages yourself, do not edit `out/`, the pass marks or the instructions, and do not open `data/trial-key.jsonl.gz`. `codex exec` needs the network and your sign-in, so the command has to run outside the sandbox: ask for approval. If a check does not pass, stop and report the figures.
