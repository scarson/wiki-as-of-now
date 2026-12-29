# ABOUTME: Sends batches of regulation paragraphs to `codex exec`, checks every answer, and scores the result. Python 3 only, no packages.
# ABOUTME: Usage: python3 run.py trial|trial-check|full|full-check|report [--model M] [--effort E] [--jobs N] [--limit BATCHES]
import argparse, concurrent.futures, gzip, json, pathlib, random, shutil, subprocess, sys, tempfile, threading

HERE = pathlib.Path(__file__).resolve().parent
DEFAULTS = {"trial": ("gpt-6.2-sol", "medium"), "full": ("gpt-6.2-sol", "medium"), "trial-check": ("gpt-6.3-astra", "high"), "full-check": ("gpt-6.3-astra", "high")}
READ_BATCH, CHECK_BATCH, SAMPLE = 50, 25, 600
STOP_AFTER = 5
halt = threading.Event()

def rows(name):
    with gzip.open(HERE / "data" / f"{name}.jsonl.gz", "rt", encoding="utf-8") as h: return [json.loads(l) for l in h]

def answers(step):
    out = {}
    for f in sorted((HERE / "out" / step).glob("batch-*.json")): out.update({a["n"]: a for a in json.loads(f.read_text(encoding="utf-8"))["answers"]})
    return out

PLAIN = str.maketrans({"“": '"', "”": '"', "‘": "'", "’": "'", "–": "-", "—": "-", "\u00a0": " "})
flat = lambda s: " ".join(s.translate(PLAIN).split())

def problem(items, got, reading):
    """Says what is wrong with a batch of answers, or None."""
    if [a["n"] for a in got] != [i["n"] for i in items]: return "answers do not match the items one for one"
    if reading:
        for i, a in zip(items, got):
            if a["expired"] and (not a["sentence"].strip() or flat(a["sentence"]) not in flat(i["paragraph"])): return f"item {a['n']}: sentence is not word for word"
    return None

def ask(step, k, items, model, effort, codex):
    target = HERE / "out" / step / f"batch-{k:04d}.json"
    if target.exists() or halt.is_set(): return "kept" if target.exists() else "stopped"
    reading = not step.endswith("-check"); kind = "reader" if reading else "checker"
    shown = [{x: i[x] for x in ("n", "cite", "heading", "enclosing", "listed", "paragraph") if x in i} for i in items]
    prompt = "\n\n".join([(HERE / f"{kind}.md").read_text(encoding="utf-8"), (HERE / "rubric.md").read_text(encoding="utf-8"), f"asOf: {items[0]['asOf']}", json.dumps(shown, ensure_ascii=False, indent=1)])
    said = ""
    for attempt in range(3):
        if halt.is_set(): return "stopped"
        with tempfile.TemporaryDirectory() as empty:
            reply = pathlib.Path(empty) / "reply.json"
            cmd = [codex, "exec", "-m", model, "--effort", effort, "-s", "read-only", "--ephemeral", "--ignore-user-config", "--no-subagents", "--web-search", "disabled", "--skip-git-repo-check", "-C", empty, "--output-schema", str(HERE / f"{kind}.schema.json"), "-o", str(reply), "-"]
            try: r = subprocess.run(cmd, input=prompt, capture_output=True, text=True, encoding="utf-8", timeout=1800)
            except subprocess.TimeoutExpired: said = "timed out"; continue
            if r.returncode or not reply.exists(): said = (r.stderr or r.stdout).strip()[-300:]; halt.wait(20 * (attempt + 1)); continue
            try: got = json.loads(reply.read_text(encoding="utf-8"))["answers"]
            except (ValueError, KeyError, TypeError): said = "reply was not the JSON asked for"; continue
        said = problem(items, got, reading)
        if said is None:
            part = target.with_suffix(".part"); part.write_text(json.dumps({"model": model, "effort": effort, "answers": got}, ensure_ascii=False), encoding="utf-8"); part.replace(target)
            return "done"
    return f"failed: {said}"

def work(step, items, size, a):
    codex = shutil.which("codex") or sys.exit("The codex program was not found. Install it with: npm install -g @openai/codex, then run: codex login")
    model, effort = a.model or DEFAULTS[step][0], a.effort or DEFAULTS[step][1]
    folder = HERE / "out" / step; folder.mkdir(parents=True, exist_ok=True)
    settings = folder / "settings.json"; now = {"model": model, "effort": effort}
    if settings.exists() and json.loads(settings.read_text()) != now: sys.exit(f"{folder} already holds answers from {settings.read_text()}. Rename that folder to try other settings.")
    settings.write_text(json.dumps(now))
    batches, group = [], []
    for i in items:
        if group and (len(group) == size or group[0]["asOf"] != i["asOf"]): batches.append(group); group = []
        group.append(i)
    if group: batches.append(group)
    todo = [(k, b) for k, b in enumerate(batches, 1) if not (folder / f"batch-{k:04d}.json").exists()][:a.limit]
    print(f"{step}: {len(batches)} batches, {len(todo)} to run now with {model} at {effort} effort, {a.jobs} at a time", flush=True)
    bad = streak = 0
    with concurrent.futures.ThreadPoolExecutor(a.jobs) as pool:
        waiting = {pool.submit(ask, step, k, b, model, effort, codex): k for k, b in todo}
        for n, f in enumerate(concurrent.futures.as_completed(waiting), 1):
            state = f.result()
            if state == "stopped": continue
            if state.startswith("failed"):
                bad += 1; streak += 1; print(f"batch {waiting[f]} {state}", flush=True)
                if streak >= STOP_AFTER and not halt.is_set(): halt.set(); print("Several batches failed in a row, probably a usage limit or a sign-in problem. Stopping. Run the same command later to carry on.", flush=True)
            else: streak = 0
            if n % 10 == 0: print(f"{n} of {len(todo)}", flush=True)
    left = sum(not (folder / f"batch-{k:04d}.json").exists() for k in range(1, len(batches) + 1))
    print(f"{step}: {left} batches still to do" if left else f"{step}: complete")
    return left == 0

def to_check(step):
    """Marked passages in a fixed random order, mixed with passages already known to be live, so a checker who says yes to everything shows."""
    source = {i["n"]: i for i in rows(step)}; marked = [a for a in answers(step).values() if a["expired"]]
    marked.sort(key=lambda a: a["n"]); random.Random("check").shuffle(marked)
    items = [{**source[a["n"]], "listed": a["sentence"]} for a in marked[:SAMPLE]] + rows("controls")
    random.Random("mix").shuffle(items)
    return sorted(items, key=lambda i: i["asOf"])

def score_check(step):
    v = answers(f"{step}-check"); controls = {i["n"] for i in rows("controls")}
    if not v: return None
    real = [a["verdict"] for n, a in v.items() if n not in controls]; known = [a["verdict"] for n, a in v.items() if n in controls]
    held, caught = real.count("expired") / max(1, len(real)), sum(x != "expired" for x in known) / max(1, len(known))
    print(f"  checker upheld {real.count('expired')} of {len(real)} marks ({held:.1%}); turned down {sum(x != 'expired' for x in known)} of {len(known)} known-live passages ({caught:.0%})")
    return held >= .95 and caught >= .8

def report():
    key = {r["n"]: r for r in rows("trial-key")}; removals = rows("removals"); t = answers("trial")
    if t:
        marked = {n for n, a in t.items() if a["expired"]}; new = [n for n in t if key[n]["kind"] == "current"]
        units = {u for n in marked for u in key[n]["units"]}
        found = sum(r["rules"] or r["cite"] in units for r in removals)
        print(f"Trial, {len(t)} of {len(key)} paragraphs read")
        print(f"  marked {len(marked & set(new))} of {len(new)} current paragraphs; the first trial marked {sum(key[n]['earlier'] for n in new)}, both {sum(key[n]['earlier'] and n in marked for n in new)}")
        print(f"  past removals found with the rules: {found} of {len(removals)} (rules alone 29, first trial 48, pass mark 40)")
        ok = score_check("trial")
        if len(t) == len(key) and ok is not None: print("  TRIAL PASSED" if ok and found >= 40 else "  TRIAL NOT PASSED: do not run the full read with these settings")
    f = answers("full")
    if f:
        total = len(rows("full")); marked = [a for a in f.values() if a["expired"]]
        print(f"Full read, {len(f)} of {total} paragraphs read, {len(marked)} marked")
        ok = score_check("full"); expected = len(to_check("full"))
        if len(f) == total and ok is not None and len(answers("full-check")) == expected:
            print("  FULL READ PASSED" if ok else "  FULL READ NOT PASSED: these entries should not go on the list")
            source = {i["n"]: i for i in rows("full")}; v = answers("full-check")
            with open(HERE / "out" / "results.jsonl", "w", encoding="utf-8") as h:
                for a in sorted(marked, key=lambda a: a["n"]):
                    s = source[a["n"]]; h.write(json.dumps({**{x: s[x] for x in ("title", "section", "index", "cite")}, "sentence": a["sentence"], "why": a["why"], "check": v.get(a["n"], {}).get("verdict")}, ensure_ascii=False) + "\n")
            print("  wrote out/results.jsonl")
    if not t and not f: print("Nothing has been read yet.")

if __name__ == "__main__":
    p = argparse.ArgumentParser(); p.add_argument("step", choices=[*DEFAULTS, "report"]); p.add_argument("--model"); p.add_argument("--effort"); p.add_argument("--jobs", type=int, default=6); p.add_argument("--limit", type=int)
    a = p.parse_args()
    if a.step == "report": report(); sys.exit()
    checking = a.step.endswith("-check"); base = a.step.removesuffix("-check")
    if checking and len(answers(base)) < len(rows(base)): sys.exit(f"Finish `python3 run.py {base}` first.")
    done = work(a.step, to_check(base) if checking else rows(base), CHECK_BATCH if checking else READ_BATCH, a)
    if done: report()
    sys.exit(0 if done else 1)
