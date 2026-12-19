---
title: "02. Setup, Commits & The Staging Area"
description: "One-time global Git configuration, initializing a repository with git init, why the staging area separates picking files (git add) from snapping (git commit), inspecting history with git log, and protecting secrets with .gitignore."
keywords: ["git init", "git config", "git status", "git add", "git commit", "staging area", "git log", ".gitignore", ".env"]
tags: ["git", "commits", "staging-area", "gitignore"]
sidebar_position: 3
---

# 02. Setup, Commits & The Staging Area

## Learning Objectives

By the end of this chapter, you will be able to:
1. Configure global author metadata (`user.name`, `user.email`) and default branch name (`main`), and initialize a repo with `git init`.
2. Interpret **`git status`** colors accurately (red untracked/modified vs green staged) and decode **`git commit`** bracket summaries.
3. Explain **why Git separates `git add` from `git commit`** via the Staging Area tray, inspect commits via `git log --oneline`, and exclude secrets safely with **`.gitignore`**.

---

## 1. One-Time Setup, `git init`, and `git status`

Every commit stamps an author name and email permanently onto history. Before your very first commit on a laptop, configure three global defaults once:

```bash
git --version                                  # verify installation (macOS Xcode CLT / Git Bash / pkg)
git config --global user.name "Sam Lee"
git config --global user.email "sam@example.com"
git config --global init.defaultBranch main     # match GitHub's standard branch name
```

Next, inside `todo-app/` containing our starter `index.html`, run:

```bash
git init      # creates hidden .git/ storage directory inside todo-app/
git status    # checks working tree vs staging vs latest commit
```

![Git global config, git init creating .git/, git status colors, and commit hash breakdown](./diagrams/git-02-setup-config-init-status.svg)

Read `git status` carefully—**its colors map directly to Places 1 and 2**:
- **Red (`Untracked files` / `modified`):** Files sitting in your Working Tree that are *not* packed on the tray yet.
- **Green (`Changes to be committed`):** Files copied onto the **Staging Area** ready for your next snapshot.

When you run `git commit -m "Add task list"`, Git outputs:

```text
[main (root-commit) 374b164] Add task list
 1 file changed, 2 insertions(+)
```

- `main`: branch receiving the snapshot.
- `(root-commit)`: repository's initial snapshot (`parent = none`).
- `374b164`: shortened 7-character hex prefix of the full SHA-1 object ID.

---

## 2. Why Have a Staging Area at All? (`git add` vs `git commit`)

Students frequently complain: *"Why do I always have to type BOTH `git add` and `git commit`? Why can't Git just commit all changed files in one command?"*

Imagine mid-workday reality in `todo-app/`:
- You started writing a `<form>` in `index.html`, **half-finished and missing its submit button**.
- Meanwhile, you completely finished `style.css` (`body { font-family: ... }`).

If Git saved everything indiscriminately on `commit`, your snapshot would lock a half-broken form into history alongside finished CSS! Because Git places a **Staging Area tray** between your Working Tree and `.git/`:

1. Run **`git add style.css`** → copies **only finished `style.css`** onto the tray while leaving half-done `index.html` cleanly in the Working Tree.
2. Run **`git commit -m "Add styles"`** → archives a clean, working commit (`6554820`) containing *only* `style.css` + the previous clean `index.html`!
3. Later, once `index.html`'s Add button works, run **`git add .`** (the `.` stages *all* remaining modified/new files cleanly) and commit `Add task form` (`03b122d`).

![Why Staging Area exists: packing style.css while leaving unfinished index.html in Working Tree](./diagrams/git-02-add-commit-staging-tray.svg)

---

## 3. Reading History (`git log`) & Hiding Secrets (`.gitignore`)

Run **`git log --oneline`** to list committed snapshots compactly, **newest on top**:

```text
03b122d (HEAD -> main) Add task form
6554820 Add styles
374b164 Add task list
```

Write messages for your future self during an outage: `"Add task form"` explains *what changed*; `"stuff"` or `"wip"` wastes everyone's time.

**Critical Security Habit (`.gitignore`):** Suppose your project adds a secret API password file `.env`. If you blindly run `git add .`, `.env` embeds into a commit and later uploads publicly to GitHub! Create **`.gitignore`** containing `.env` **before** `.env` is ever staged:
- Once `.gitignore` lists `.env`, **`git status` completely hides `.env`** and **`git add .` skips it automatically**!
- *(Important edge case: `.gitignore` ONLY ignores untracked files! Once a secret file was added & committed earlier, adding it to `.gitignore` later does NOT erase it from `.git/` history—you must rotate the secret immediately.)*

![git log --oneline chronological timeline with HEAD pointer and .gitignore protecting secrets](./diagrams/git-02-log-and-gitignore.svg)

---

## 4. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> A developer accidentally ran `git add .` and committed `.env`, then realized their mistake and added `.env` to `.gitignore` in the next commit before pushing to GitHub. Is the API key safe?</summary>

**Answer:** **No!** Two bugs remain: (1) `.env` is still permanently recorded inside the earlier commit in `.git/` (which gets pushed to GitHub so anyone cloning or viewing commit history can read it cleanly); (2) Git keeps tracking any file *already* in `.git/` even if its name later enters `.gitignore`. Treat any committed secret as compromised—**rotate/revoke the key immediately**.
</details>

<details>
<summary><strong>Question 2:</strong> Suppose you stage `index.html` (`git add index.html`), then edit another line in `index.html` before running `git commit`. Which version enters the commit?</summary>

**Answer:** The **older staged version** copied onto the Staging Area tray at the moment of `git add`! Running `git status` will actually show `index.html` *twice*: green under *"Changes to be committed"* (version 1 on the tray) and red under *"Changes not staged for commit"* (your newer edit in Working Tree). Run `git add index.html` again before committing to include the newer edit.
</details>

---

## Chapter Navigation

- **Previous:** [01. Version Control, Git & GitHub](#docs_git_01-version-control-and-github)
- **Next:** [03. Push, Pull & Clone: Collaborating Remotely](#docs_git_03-remote-push-clone-pull)
