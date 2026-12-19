---
title: "04. Branches, HEAD & Fast-Forward Merges"
description: "Why committing unfinished multi-day features directly onto main breaks teammates, what branches and HEAD actually are inside .git/, how git switch swaps Working Tree files cleanly, and how fast-forward merges work."
keywords: ["git branch", "git switch", "HEAD", "fast-forward merge", "git merge", "feature branch"]
tags: ["git", "branches", "HEAD"]
sidebar_position: 5
---

# 04. Branches, HEAD & Fast-Forward Merges

## Learning Objectives

By the end of this chapter, you will understand:
1. Why committing half-built features onto `main` harms your team—and how **feature branches** isolate work safely.
2. What a Git branch really is (**a tiny 41-byte commit pointer**, *not* a duplicated folder) and how **`HEAD`** identifies the active branch.
3. How **`git switch`** swaps files inside your Working Tree automatically, and how an uncontested **`git merge`** advances via **fast-forward**.

---

## 1. Branches Are Lightweight Pointers (`HEAD -> branch -> commit`)

Our club To-Do app needs a multi-day login page. You want backed-up save points as you build `login.html`—**yet committing a half-broken login screen onto `main` hands broken code to every teammate who runs `git pull`!**

The solution is a **branch**: create an isolated line of commits without disturbing `main`:

```bash
git branch                      # lists branches (* marks active)
git switch -c feature/login     # creates branch & switches HEAD (legacy: git checkout -b feature/login)
```

![Branches and HEAD pointer mechanics showing feature/login advancing while main stays untouched](./diagrams/git-04-branches-head-pointer.svg)

Demystify two words that confuse students for years:
- **A branch** (`main`, `feature/login`) is **not a duplicate folder of files**. Inside `.git/refs/heads/`, a branch is literally one tiny pointer storing the 40-character SHA of *one commit*! Creating `feature/login` costs zero copied source history.
- **`HEAD`** is Git's **"You are here" pin** (`.git/HEAD`). It points at the active branch name (`ref: refs/heads/feature/login`), which points at its latest commit (`HEAD -> feature/login`). When you commit `"Add login page"` (`1432737`), **only the branch pinned under `HEAD` advances** (`feature/login`), leaving `main` and `origin/main` cleanly untouched back at `Add README` (`9ed8181`)!

---

## 2. Watching `git switch` Swap Your Folder & Fast-Forward Merge

Notice the physical magic in your folder when you switch branches:
- Run **`git switch main`** → **`HEAD`** moves back to `main` → run `ls`: **`login.html` vanishes from your folder (`3` visible files)!** Don't panic—`login.html` sits safely archived inside commit `1432737`!
- Run **`git switch feature/login`** → **`HEAD`** moves forward to `feature/login` → `ls` restores **`login.html` cleanly (`4` files)!**

`git switch` synchronizes your Working Tree (`Place 1`) to match whichever snapshot `HEAD` points at.

Once `login.html` is complete and tested:

```bash
git switch main                 # return HEAD to main
git merge feature/login         # bring feature/login commits into main
git push                        # share updated main with GitHub
```

![git switch swapping Working Tree files and fast-forward merge sliding main forward](./diagrams/git-04-switch-files-and-ff-merge.svg)

Notice `git merge feature/login` prints **`Fast-forward`**: because `main` gained zero new commits while you built the login page, there is no divergence to combine—Git simply **slides the `main` label forward** along existing commits from `9ed8181` to `1432737`.

---

## 3. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Suppose you run `git switch main` and see `login.html` disappear from VS Code's file explorer. Did Git delete your work?</summary>

**Answer:** **No.** `login.html` remains safely stored inside commit `1432737` pointed to by `feature/login` in `.git/`. Your Working Tree reflects only the snapshot under `HEAD` (`main`, which has not merged `feature/login` yet). Running `git switch feature/login` restores `login.html` instantaneously.
</details>

<details>
<summary><strong>Question 2:</strong> Why does modern Git (`2.23+`) provide `git switch` alongside the classic `git checkout` command?</summary>

**Answer:** Classic `git checkout` was heavily overloaded—doing two totally unrelated operations (`git checkout <branch>` to switch branches vs `git checkout -- <file>` to throw away local file edits in the Working Tree!). Splitting `checkout` into **`git switch`** (move `HEAD`/branches) and **`git restore`** (discard file changes) prevents accidental file loss from typing errors.
</details>

---

## Chapter Navigation

- **Previous:** [03. Push, Pull & Clone: Collaborating Remotely](#docs_git_03-remote-push-clone-pull)
- **Next:** [05. Merge Conflicts & Two-Parent Commits](#docs_git_05-merge-conflicts)
