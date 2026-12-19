---
title: "01. Version Control, Git & GitHub"
description: "Why ad-hoc file copies fail teams, how Linus Torvalds created Git in 2005 after the BitKeeper split, and the architectural distinction between Git (local distributed VCS) and GitHub (remote collaboration host)."
keywords: ["version control", "Git", "GitHub", "Linus Torvalds", "BitKeeper", "DVCS", "snapshots"]
tags: ["git", "version-control", "github"]
sidebar_position: 2
---

# 01. Version Control, Git & GitHub

## Learning Objectives

By the end of this chapter, you will understand:
1. Why copying files manually (`index_final.html`, `index_final_v2.html`) collapses as soon as teammates collaborate.
2. Why **Linus Torvalds** invented Git in **April 2005** and what a distributed version control snapshot actually stores.
3. The strict boundary between **Git** (local version engine that works offline) and **GitHub** (networked remote host for sharing and code review).

---

## 1. The Problem: File-Copy Chaos (`index_final_v2.html`)

Suppose you and a teammate co-run a campus club whose room reservations and tasks keep getting lost under memes in group chat. You start building a tiny **To-Do** web app (`index.html`).

Before every big edit, people without version control duplicate files manually *"just in case"*:
`index_final.html`, `index_final_v2.html`, `index_really_final.html`, `index_final_FIXED.html`. Worse, your teammate emails `index_final_MINE.html`—**now neither person knows which file holds whose latest fixes!**

![Manual file-copy and emailed-zip chaos replaced by one folder tracked in Git snapshots](./diagrams/git-01-final-v2-vs-snapshots.svg)

**Git eliminates manual duplicates completely.** You keep **one clean directory** (`todo-app/index.html`) on disk, while Git quietly archives every milestone inside `.git/` as an immutable **snapshot (commit)** containing:
- The state of tracked files at that moment.
- The **author** who created it.
- A human **commit message** explaining *why* (`"Add task list"`).
- Cryptographic link(s) to parent commit(s).

---

## 2. Origin Story & Git vs GitHub

Git was born out of necessity in **2005** during Linux kernel development. Kernel maintainers previously relied on a proprietary tool called **BitKeeper**, until the company revoked free usage rights. Frustrated by existing alternatives, Linux creator **Linus Torvalds** built his own distributed version control tool in roughly ten days—famously recording Git's first snapshot (`e83c516`) on **April 7, 2005**:

> *"Initial revision of 'git', the information manager from hell."*

![Git 2005 origin under Linus Torvalds and strict separation of offline Git vs online GitHub](./diagrams/git-01-git-vs-github-offline.svg)

Notice the foundational distinction that confuses nearly every beginner:

| Dimension | Git | GitHub (or GitLab / Bitbucket) |
|---|---|---|
| **What It Is** | Distributed Version Control System (CLI / local storage engine) | Web platform hosting remote Git repositories + PRs + Actions |
| **Internet Needed?** | **No.** Works `100%` offline on an airplane—every commit saves locally inside `.git/`. | **Yes.** Reached over HTTPS/SSH to sync commits across teams. |
| **What Each Copy Has** | Complete project snapshot history (`c1 → c2 → c3 → c4`) right on your laptop | Shared authoritative origin + UI (`395M` public repos; `518.7M` merged PRs/yr in Octoverse 2025) |

---

## 3. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> If GitHub goes completely down during an AWS outage for 4 hours, can developers continue committing changes, inspecting history (`git log`), and switching branches on their laptops?</summary>

**Answer:** **Yes!** Because Git is a *distributed* version control system, your laptop holds the complete repository database inside `.git/`—all commits, diffs, logs, and branches remain `100%` functional offline. You only need GitHub connectivity later when running `git push` or `git pull`.
</details>

<details>
<summary><strong>Question 2:</strong> Why shouldn't two teammates sync code by uploading folders to Google Drive or Dropbox instead of Git + GitHub?</summary>

**Answer:** Cloud file sync blindly overwrites concurrent edits on a timer with no line-level diff awareness, no atomic multi-file snapshots, no commit messages explaining intent, no staging tray to omit unfinished files, and no merge-conflict markers when both edit the same line.
</details>

---

## Chapter Navigation

- **Previous:** [00. Overview: Where Your Work Actually Goes](#docs_git_00-overview)
- **Next:** [02. Setup, Commits & The Staging Area](#docs_git_02-setup-commits-and-staging)
