---
title: "05. Merge Conflicts & Two-Parent Commits"
description: "Why concurrent edits on the same line trigger a merge conflict, how to read <<<<<<< HEAD / ======= / >>>>>>> markers without panic, resolve cleanly, abort safely with --abort, and read two-parent commits in git log --graph."
keywords: ["merge conflict", "conflict markers", "HEAD", "merge commit", "git merge --abort", "git log --graph", "two-parent commit"]
tags: ["git", "merge-conflicts", "branching"]
sidebar_position: 6
---

# 05. Merge Conflicts & Two-Parent Commits

## Learning Objectives

By the end of this chapter, you will be able to:
1. Distinguish changes Git merges **automatically** (different files or non-overlapping lines) from changes that trigger a **merge conflict**.
2. Read the exact meaning of **`<<<<<<< HEAD`**, **`=======`**, and **`>>>>>>> feature/...`** conflict markers inside a conflicted file.
3. Resolve any conflict deterministically via **`edit → remove markers → git add → git commit`** (or bail out cleanly with **`git merge --abort`**).
4. Explain what makes a **merge commit** geometrically distinct from normal commits (`2 parents` vs `1 parent`) in `git log --oneline --graph`.

---

## 1. How a Merge Conflict Happens (`Auto-Merge` vs `CONFLICT`)

While you build a branch **`feature/title`** updating the page heading to `<h1>My Tasks</h1>` and turning `style.css` teal (`ee8bd72`), your teammate pulls the login page, takes a shortcut directly onto `main`, changes that exact same heading line to `<h1>Team To-Do</h1>` (`cdcf193`), and pushes.

When you switch to `main`, run `git pull` (sliding `main` to your teammate's `cdcf193`), and execute `git merge feature/title`, Git pauses:

```text
Auto-merging style.css
CONFLICT (content): Merge conflict in index.html
Automatic merge failed; fix conflicts and then commit the result.
```

![Divergent edits triggering a merge conflict in index.html while style.css auto-merges](./diagrams/git-05-divergent-same-line-conflict.svg)

Run **`git status`** immediately to stay calm and oriented:
- **`style.css`** already appears green under *"Changes to be committed"* — only your branch changed it, so Git merged `style.css` cleanly without bothering you!
- **`index.html`** appears red under *"Unmerged paths (`both modified`)"* — **both `main` and `feature/title` edited the exact same line (`<h1>`), and Git refuses to silently overwrite either person's work.** Nothing is broken! (If you ever hit a conflict at a bad time and want to retreat untouched, **`git merge --abort`** instantly restores both Working Tree and Staging Area to right before you ran `git merge`.)

---

## 2. Inside the File: Conflict Markers & Resolution

Open `index.html`:

```html
<<<<<<< HEAD
<h1>Team To-Do</h1>
=======
<h1>My Tasks</h1>
>>>>>>> feature/title
<ul id="tasks"></ul>
```

![Decoding <<<< HEAD, ====, and >>>> markers and the 3-step edit-add-commit fix](./diagrams/git-05-conflict-markers-and-resolve.svg)

Why is your teammate's `Team To-Do` sitting under `HEAD` instead of your `My Tasks`? Remember **`HEAD` is your "You are here" pin**! You switched onto **`main`** (`cdcf193`, containing the teammate's pulled rename) before merging `feature/title` into it:
- Between **`<<<<<<< HEAD`** and **`=======`** lies **current `HEAD`'s version** (`main`: `Team To-Do`).
- Between **`=======`** and **`>>>>>>> feature/title`** lies **the incoming branch's version** (`feature/title`: `My Tasks`).
- Everything outside those markers (`<ul>`, `<input>`, `<footer>`) already merged cleanly!

**The Universal 3-Step Fix:**
1. **Edit the file:** Choose theirs, choose yours, or combine both (here **`<h1>Team Tasks</h1>`**)—and **delete all three marker lines** (`<<<<<<<`, `=======`, `>>>>>>>`). *(Never leave markers in code—browsers/compilers choke on them!)*
2. **Tell Git it is fixed:** Run **`git add index.html`** to pack the resolved file onto the Staging Area tray.
3. **Record the join:** Run **`git commit -m "Merge feature/title"`** (`3e1b9b2`) and `git push`.

---

## 3. Reading Two-Parent Merge Commits (`git log --graph`)

Notice why Git created a brand-new commit `3e1b9b2` here instead of fast-forwarding like `feature/login`: **both branches had moved independently since branching from `1432737`.**

Run **`git log --oneline --graph`** to inspect the geometry:

```text
*   3e1b9b2 (HEAD -> main) Merge feature/title
|\
| * ee8bd72 (feature/title) Rename to My Tasks
* | cdcf193 (origin/main) Rename to Team To-Do
|/
* 1432737 (feature/login) Add login page
```

![git log --oneline --graph showing a two-parent merge commit joining divergent branches](./diagrams/git-05-two-parent-merge-graph.svg)

Read the ASCII drawing bottom-up: after `1432737`, history forks into two columns (`cdcf193` on `main`, `ee8bd72` on `feature/title`), then rejoins at `3e1b9b2`. Whereas every ordinary commit stores **1 parent**, a **merge commit stores 2 parent pointers**—recording permanently *where you were* (`parent 1: cdcf193`) and *what you brought in* (`parent 2: ee8bd72`).

---

## 4. Seminar Check-In

<details>
<summary><strong>Question 1:</strong> Suppose you open a conflicted file, keep `<h1>Team Tasks</h1>`, **forget to delete the `=======` and `>>>>>>>` lines**, and run `git add . && git commit`. What happens?</summary>

**Answer:** Git happily commits the literal characters `=======` and `>>>>>>>` right inside `index.html`! Remember Git treats `git add <file>` as your explicit declaration *"I resolved this file manually"*—it does not parse HTML or compiler syntax to verify you stripped conflict markers (which is why linters and CI workflows in the companion CI/CD manual are essential safety nets!).
</details>

<details>
<summary><strong>Question 2:</strong> When does `git merge` create a **two-parent merge commit** vs performing a **fast-forward slide**?</summary>

**Answer:** By default, Git fast-forwards whenever the target branch (`main`) contains zero commits ahead of the fork point (history stays a straight line). When **both** branches acquired commits since diverging (non-linear diamond), Git performs a 3-way merge creating a two-parent merge commit (unless `--no-ff` explicitly forces a join commit even on straight paths, as GitHub Pull Requests do!).
</details>

---

## Chapter Navigation

- **Previous:** [04. Branches, HEAD & Fast-Forward Merges](#docs_git_04-branches-head-and-merge)
- **Next:** [06. Pull Requests: Team Review Before Merging](#docs_git_06-pull-requests-and-reviews)
