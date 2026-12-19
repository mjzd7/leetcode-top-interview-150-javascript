---
title: "07. The Daily Five & Master Cheat Sheet"
description: "Distilling everyday engineering Git workflow down to The Daily Five, fixing the common 'divergent branches' git pull error once, and synthesizing all 12 commands across the 4-place mental model."
keywords: ["daily five", "git cheat sheet", "divergent branches", "pull.rebase false", "12 git commands"]
tags: ["git", "cheat-sheet", "workflow", "synthesis"]
sidebar_position: 8
---

# 07. The Daily Five & Master Cheat Sheet

## Learning Objectives

By the end of this final chapter, you will be able to:
1. Run **The Daily Five** cycle smoothly in `95%` of everyday software tasks without looking up documentation.
2. Diagnose and configure away the **`fatal: Need to specify how to reconcile divergent branches`** error cleanly.
3. Map all **12 core Git commands** onto their exact destination inside the **Four Places Model**.

---

## 1. The Daily Five & Fixing Divergent Pulls

Once setup, remotes, and branching habits are in place, `95%` of your workday reduces cleanly to **five repeating commands**:

1. **`git status`** — inspect modified (red) vs staged (green) files.
2. **`git add`** — pick finished changes onto the Staging Area tray.
3. **`git commit -m "..."`** — save a durable local snapshot into `.git/`.
4. **`git pull`** — sync teammates' new commits from GitHub before/while integrating.
5. **`git push`** — publish your branch's commits onto GitHub.

**Common Practical Snag (`divergent branches`):** If both you and a teammate accidentally committed directly onto `main`, modern Git (`2.27+`) halts `git pull` with:

```text
fatal: Need to specify how to reconcile divergent branches.
```

Configure your laptop once to handle this safely via a standard merge commit:

```bash
git config --global pull.rebase false
```

Running `git pull` afterward creates an automatic merge commit (`Merge branch 'main' of ...` — save and close the commit editor if prompted), reconciling both sides cleanly! Even better, use **feature branches + Pull Requests** (`Ch. 04 & 06`) so shared `main` stays conflict-free until reviewed merge time.

![The Daily Five workflow loop and one-time pull.rebase false configuration for divergent branches](./diagrams/git-07-daily-five-and-divergent-pull.svg)

---

## 2. Complete Reference Cheat Sheet (6 Questions · 12 Commands)

![Complete Git cheat sheet mapping 6 questions, 12 commands, 4 storage places, and Daily Five](./diagrams/git-07-complete-git-cheat-sheet.svg)

| Command | Category | What It Moves / Shows |
|---|---|---|
| `git status`, `git log`, `git branch` | **Read-Only Inspection** | Observe Working Tree, commit history DAG, and branch list — zero state mutation |
| `git init` | **Repository Bootstrap** | Creates hidden `.git/` directory inside project root |
| `git add <file \| .>` | **Tree → Staging Tray** | Copies chosen edits onto Staging Area; marks merge conflict resolved |
| `git commit -m "..."` | **Staging Tray → `.git/`** | Records immutable snapshot & advances current `HEAD` branch pointer |
| `git remote add origin <url>` | **Link Cloud Remote** | Stores GitHub address under short alias `origin` (once per project) |
| `git clone <url>` | **GitHub → Fresh Laptop** | Downloads complete history + files + configures `origin` automatically |
| `git push (-u origin <br>)` | **`.git/` → GitHub** | Uploads committed objects & updates remote branch + `origin/<br>` note |
| `git pull` | **GitHub → Laptop** | Updates `origin/<br>` note & advances/merges active local branch + files |
| `git switch (-c) <branch>` | **Move `HEAD` Pin** | Creates/switches active branch & swaps Working Tree to its snapshot |
| `git merge <branch>` (`--abort`) | **Combine Histories** | Fast-forwards linear branch or creates 2-parent merge commit (`--abort` cancels conflict) |

---

## 3. Seminar Final Check-In

<details>
<summary><strong>Comprehensive Mental Model Audit:</strong> Trace step by step what changes across all Four Places (`Working Tree`, `Staging Area`, `.git/`, `GitHub`) AND branch pointers (`HEAD`, `main`, `origin/main`) during: `echo hi > a.txt` → `git add a.txt` → `git commit -m "a"` → `git switch -c feat` → `git push -u origin feat`.</summary>

**Answer:**
1. **`echo hi > a.txt`:** Only **Working Tree** changes (`a.txt` untracked red); Staging, `.git/`, GitHub, and all pointers unchanged.
2. **`git add a.txt`:** Copies snapshot blob of `a.txt` into **Staging Area** (green); Working Tree keeps file; `.git/` commit graph & pointers unchanged.
3. **`git commit -m "a"`:** Writes commit object (`c_new`) into **`.git/`**, clears staged diff matching `HEAD`, advances active branch pointer **`main`** forward; `HEAD -> main`; **`origin/main`** stays behind; **GitHub** untouched.
4. **`git switch -c feat`:** Creates new pointer `feat` at `c_new` and switches **`HEAD -> feat`**. Working Tree & files remain identical since `feat` and `main` share `c_new`.
5. **`git push -u origin feat`:** Uploads `c_new` (and any unshared ancestors) to **GitHub**, creates branch `feat` on GitHub, binds tracking, and records local bookmark `origin/feat` pointing at `c_new`.
</details>

---

## Chapter Navigation

- **Previous:** [06. Pull Requests: Team Review Before Merging](#docs_git_06-pull-requests-and-reviews)
- **Return to:** [One-Shot Master Synthesis](#docs_git_index)
