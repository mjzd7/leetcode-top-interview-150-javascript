---
title: "06. Pull Requests: Team Review Before Merging"
description: "Why self-merging into main skips critical context reviews, and the full GitHub Pull Request lifecycle: pushing branches with -u, red/green diffs, inline review comments, updating PRs in place, --no-ff merge commits, and git pull sync."
keywords: ["pull request", "PR", "code review", "LGTM", "diff", "--no-ff", "origin/feature"]
tags: ["git", "pull-requests", "github", "code-review"]
sidebar_position: 7
---

# 06. Pull Requests: Team Review Before Merging

## Learning Objectives

By the end of this chapter, you will understand:
1. Why pushing a local merge straight to `main` lets visual, security, or architectural blind spots reach teammates unchecked.
2. The complete **5-step Pull Request lifecycle** (`branch → push -u → open PR & review diff → push fixes to same branch → merge & pull`).
3. Why **`git pull`** (downloading commits) is completely distinct from a **Pull Request**, and why GitHub defaults to **`--no-ff`** two-parent merge commits.

---

## 1. Self-Merging Blind Spots & Pushing a Feature Branch

Suppose you build a dark theme on `style.css` (`background: #111; color: white`), test it locally without spotting contrast issues, merge locally, and push to `main`. Your teammate pulls—and immediately spots that our earlier **teal** `<h1>Team Tasks</h1>` heading is nearly unreadable against the dark background!

Instead of merging locally alone, ask GitHub teammates to inspect changes *before* they land on `main`:

```bash
git switch -c feature/dark-theme
# edit style.css -> git add . && git commit -m "Add dark theme"
git push -u origin feature/dark-theme
```

GitHub creates the remote branch (`origin/feature/dark-theme` tracked on your laptop) and prints a direct URL to open **Pull Request #1 (`feature/dark-theme → main`)**.

![5-step Pull Request workflow: push branch, diff inspection, reviewer LGTM, --no-ff merge, and pull sync](./diagrams/git-06-pr-diff-review-merge.svg)

---

## 2. Diff Inspection, In-Place Fixes, `--no-ff`, and `git pull`

Walk through every stage on GitHub cleanly:
1. **The Diff (`red` vs `green` lines):** Clicking **Files changed** displays the exact line-level delta: old lines in red (`- body { ... }`), new lines in green (`+ body { ... background: #111; color: white; }`). Notice our change didn't touch `h1` color, yet the reviewer sees the full visual context!
2. **Inline Review & Fixing in Place:** Teammate leaves a comment on the CSS line noting the illegible teal `<h1>`. You stay on **`feature/dark-theme`**, lighten `teal` to `turquoise`, commit `"Lighten heading for dark theme"`, and run plain **`git push`**. **Because PR #1 watches the branch `feature/dark-theme`, it updates automatically** (`now 2 commits`)—you never close and re-open the PR!
3. **Approval (`LGTM`) & `--no-ff` Merge Commit:** Teammate types **`LGTM`** (*Looks Good To Me*) and clicks **Merge pull request**. Even when `main` hasn't moved since branching (where local `git merge` would fast-forward), GitHub's default option runs **`git merge --no-ff`** (*no fast-forward*), explicitly creating a **two-parent merge commit (`Merge pull request #1`)** so every reviewed feature remains grouped cleanly in `git log --graph`.
4. **Syncing Your Laptop (`git pull`):** Switch back to `main`. Remember `git status` still prints *"up to date with origin/main"* because your laptop hasn't spoken to GitHub since the web merge! Run **`git pull`**—moving `origin/main` up and fast-forwarding your local `main` cleanly onto GitHub's merge commit.

---

## 3. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> If `main` has zero new commits while you worked on `feature/dark-theme`, why does GitHub still default to `--no-ff` (*Create a merge commit*) rather than fast-forwarding?</summary>

**Answer:** A fast-forward erases structural grouping—the two individual commits (`Add dark theme` and `Lighten heading`) blend indistinguishably into `main`'s straight line, hiding which commits belonged to PR #1 and making reverting the whole feature in one action harder (`git revert -m 1 <merge-sha>` vs hunting individual commits). Recording a explicit `--no-ff` merge commit preserves every PR as an atomic, auditable unit in `git log --graph`.
</details>

<details>
<summary><strong>Question 2:</strong> Explain the difference between running **`git pull`** in your terminal and opening a **Pull Request** on GitHub.</summary>

**Answer:** They share the word *pull* from opposite perspectives: **`git pull`** is a local download command that fetches remote commits from GitHub onto *your laptop*; a **Pull Request** is a GitHub collaboration request asking *your team/maintainers* to review and "pull" (merge) your pushed feature branch into their protected `main` branch on GitHub.
</details>

---

## Chapter Navigation

- **Previous:** [05. Merge Conflicts & Two-Parent Commits](#docs_git_05-merge-conflicts)
- **Next:** [07. The Daily Five & Master Cheat Sheet](#docs_git_07-daily-five-and-cheatsheet)
