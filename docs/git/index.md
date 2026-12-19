---
title: "Git — One-Shot Master Synthesis"
description: "Complete first-principles manual for Git and GitHub: replacing memorized CLI recipes with one spatial mental model across Working Tree, Staging Area, Local Commits, and Remote origin."
keywords: ["Git", "GitHub", "version control", "staging area", "HEAD", "branch", "merge conflict", "pull request", "git log"]
tags: ["git", "version-control", "github", "master-synthesis"]
sidebar_position: 0
---

# Git — One-Shot Master Synthesis

> *"Git stops feeling like an arbitrary soup of scary words the second you see the four places your files live—and which pointers advance when you commit or switch."*

Nearly `94%` of software engineers rely on Git (`Stack Overflow Developer Survey`), yet most students learn it backwards as opaque recipes (`"copy git add . && git commit -m ... && git push"`) with no picture of *where* changes move. The first afternoon a file fills with `<<<<<<< HEAD`, `=======`, and `>>>>>>> feature/title`, panic sets in.

In this manual, we build a shared team **To-Do web application** from one `index.html` file up to multi-developer collaboration on GitHub. Every Git command fits cleanly into **one spatial architecture with four places**, answering **six concrete engineering questions** using **twelve everyday commands**.

![The four places in Git: Working Tree, Staging Area, Local Commits, and GitHub](./diagrams/git-00-four-places-architecture.svg)

---

## Six Questions That Explain Every Command

![Git in six progressive questions roadmap](./diagrams/git-00-six-questions-roadmap.svg)

| Question | Core Problem Solved | Commands / Concepts | Key Mental Model |
|---|---|---|---|
| **1. What are Git and GitHub?** | `index_final_v2_FIXED.html` copy & email chaos | Commits · `.git/` · Remote Hosting | **Git** saves version snapshots offline locally; **GitHub** hosts shared team copies online |
| **2. How do we save a version?** | Capturing clean snapshots without saving half-broken files | `git init`, `git status`, `git add`, `git commit -m`, `git log --oneline`, `.gitignore` | Stage finished changes onto the **tray** (`git add`), write permanent snapshot (`git commit`), ignore secrets before tracking |
| **3. How do we share on GitHub?** | Protecting work from laptop loss & syncing teammates | `git remote add origin`, `git push (-u)`, `git clone`, `git pull` | **A commit is NOT a push**; `origin/main` remembers your last network handshake with GitHub |
| **4. How do we build features safely?** | Half-finished work breaking teammates on `main` | `git branch`, `git switch (-c)`, `HEAD`, `git merge` | Branches are lightweight **commit pointers**; `HEAD` is your *"you are here"* pin (`--fast-forward` slides `main` when uncontested) |
| **5. Two edits collide on one line?** | Teammate & branch both edit `<h1>` independently | Conflict markers (`<<<< HEAD`, `====`, `>>>>`), `git add`, `git commit`, `git merge --abort` | Git refuses to guess: inspect markers, pick or merge the line, delete markers, `add` + `commit` → **two-parent merge commit** |
| **6. How do teams review before merging?** | Self-merging dark theme breaks visual contrast | `git push -u origin <branch>`, PR diffs, comments (`LGTM`), `--no-ff`, `git pull` | Second pair of eyes reviews red/green line diff in a Pull Request before GitHub records a join commit onto `main` |

---

## Master Cheat Sheet: 12 Commands & The Daily Five

![Complete Git cheat sheet mapping 6 questions, 12 commands, 4 places, and Daily Five](./diagrams/git-07-complete-git-cheat-sheet.svg)

- **Three read-only inspection commands** (*never alter history or files*): `git status`, `git log`, `git branch`.
- **The Daily Five** (`95%` of daily engineering flow): `git status` → `git add` → `git commit -m "..."` → `git pull` → `git push`.

---

## Complete Study Path

| Chapter | Focus | Diagrams Included |
|---|---|---|
| **[00. Overview: Where Your Work Actually Goes](#docs_git_00-overview)** | The 4 storage locations & 6 questions replacing memorized CLI commands | `git-00-six-questions-roadmap`, `git-00-four-places-architecture` |
| **[01. Version Control, Git & GitHub](#docs_git_01-version-control-and-github)** | Why file-copy chaos breaks collaboration; Torvalds 2005 origin; Git vs GitHub | `git-01-final-v2-vs-snapshots`, `git-01-git-vs-github-offline` |
| **[02. Setup, Commits & The Staging Area](#docs_git_02-setup-commits-and-staging)** | `user.name`/branch setup, `git init`, why `git add` + `commit` are split, `.gitignore` rules | `git-02-setup-config-init-status`, `git-02-add-commit-staging-tray`, `git-02-log-and-gitignore` |
| **[03. Push, Pull & Clone: Collaborating Remotely](#docs_git_03-remote-push-clone-pull)** | `origin`, `-u`, why `commit != push`, `origin/main` tracking pointer, cloning & pulling | `git-03-remote-add-push-u`, `git-03-clone-and-pull-sync` |
| **[04. Branches, HEAD & Fast-Forward Merges](#docs_git_04-branches-head-and-merge)** | Branch pointers, `HEAD` pin, swapping working tree on `switch`, linear fast-forward merges | `git-04-branches-head-pointer`, `git-04-switch-files-and-ff-merge` |
| **[05. Merge Conflicts & Two-Parent Commits](#docs_git_05-merge-conflicts)** | Auto-merge vs same-line conflicts, resolving markers safely, `--abort`, `log --graph` | `git-05-divergent-same-line-conflict`, `git-05-conflict-markers-and-resolve`, `git-05-two-parent-merge-graph` |
| **[06. Pull Requests: Team Review Before Merging](#docs_git_06-pull-requests-and-reviews)** | Pushing feature branches, inspecting diffs, reviewer fixes, `--no-ff` join commits | `git-06-pr-diff-review-merge` |
| **[07. The Daily Five & Master Cheat Sheet](#docs_git_07-daily-five-and-cheatsheet)** | Daily loop, fixing `divergent branches` on pull, 12-command synthesis | `git-07-daily-five-and-divergent-pull`, `git-07-complete-git-cheat-sheet` |

---

## Chapter Navigation

- **Next:** [00. Overview: Where Your Work Actually Goes](#docs_git_00-overview)
