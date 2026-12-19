---
title: "00. Overview: Where Your Work Actually Goes"
description: "Replacing Git command memorization with the concrete four-place spatial model: Working Tree, Staging Area, Local Commits, and GitHub Remote."
keywords: ["Git mental model", "working tree", "staging area", "HEAD", "origin", "four places"]
tags: ["git", "overview"]
sidebar_position: 1
---

# 00. Overview: Where Your Work Actually Goes

## Learning Objectives

By the end of this introductory chapter, you will understand:
1. Why learning Git strictly as isolated CLI commands collapses during branch switches and merge conflicts.
2. The **Four Places Model** where every file edit and snapshot lives.
3. The strict distinction between **state-moving commands**, **pointer-moving commands**, and **read-only inspection commands**.

---

## 1. Beyond Memorizing Scary Commands

Ask most developers how they first learned Git and they describe typing memorized phrases from tutorials—`commit`, `push`, `pull`, `rebase`, `stash`, `fetch`, `HEAD`, `origin`, `branch`, `merge`—without a geometric picture of *what* each command moved or modified.

Git becomes transparent the moment you stop memorizing syntax in isolation and start tracking **where your bytes live**. Across our six guiding questions, every workflow you encounter on a professional engineering team reduces to a small set of deliberate moves inside **one visual architecture**:

![Git in six questions progressive roadmap](./diagrams/git-00-six-questions-roadmap.svg)

---

## 2. The Four Places Architecture

Throughout every chapter, picture four explicit storage compartments—**three inside your laptop**, **one in the cloud on GitHub**:

![The four places in Git: working tree, staging area, local commits, and GitHub](./diagrams/git-00-four-places-architecture.svg)

1. **Working Tree (Your Working Folder):** The real directory on disk you open in VS Code or a text editor (`todo-app/index.html`). Uncommitted edits turn red in `git status`.
2. **Staging Area (The Snapshot Tray):** An intermediate packing zone inside `.git/index` where you deliberately choose *which* edits belong in the next durable save (`git add`).
3. **Commits Repository (Hidden `.git/` Directory):** Immutable content-addressed history snapshots + lightweight movable bookmarks (`main`, `feature/login`, and your **"You are here" pin `HEAD`**).
4. **Remote (`GitHub` / `origin`):** A synchronized copy of commits and branches hosted online so teammates can `pull`, `clone`, review Pull Requests, and `push`.

Every command you type in a terminal falls into one of three harmless categories:
- **Look only (Zero risk):** `git status`, `git log`, `git branch` — read state and print it without changing a single byte.
- **Move snapshots between places:** `git add` (`tree → tray`), `git commit` (`tray → .git/`), `git push` (`.git/ → GitHub`), `git pull`/`git clone` (`GitHub → .git/ + tree`).
- **Move pointers / swap snapshot into folder:** `git switch`, `git merge`.

---

## 3. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Suppose you saved an edit to `index.html` in VS Code (`Cmd+S`), yet running `git log --oneline` shows no change. Using the Four Places model, why?</summary>

**Answer:** Saving in your editor only writes bytes to your **Working Tree** (Place 1). Until you stage (`git add` → Place 2) and commit (`git commit` → Place 3), `.git/` history stays unchanged, so `git log` reflects only committed snapshots.
</details>

<details>
<summary><strong>Question 2:</strong> Which three everyday Git commands can you run endlessly at any point without ever breaking repository state or losing edits?</summary>

**Answer:** `git status`, `git log` (and `--oneline --graph`), and `git branch` (with no creation/delete flags). They are purely read-only queries across Working Tree, Staging Area, and `.git/`.
</details>

---

## Chapter Navigation

- **Previous:** [One-Shot Master Synthesis](#docs_git_index)
- **Next:** [01. Version Control, Git & GitHub](#docs_git_01-version-control-and-github)
