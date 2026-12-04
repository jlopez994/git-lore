# Git Lore

Free and open-source Git superpowers for VS Code: blame, file and line history, a visual file history, revision
navigation, a commit graph you can work from (branches, checkout, merge, cherry-pick, stash…) and branch comparison.
No account, no sign-in, no trial, no paywall, no telemetry. MIT licensed.

![Git Lore](images/icon.png)

## Features

- **Current line blame.** Who changed the line under the cursor, when and why, at the end of the line. Hover it for the
  full commit message and quick actions: open the changes of that commit, show all its files, copy the SHA, open it on
  GitHub, GitLab, Bitbucket or Azure DevOps, or jump to the line history. Unsaved edits are taken into account, so lines
  never drift.
- **File blame.** `Git Lore: Toggle File Blame` (the person icon in the editor title) adds a column with the commit of
  each block of lines and a heat map: orange for recent changes, blue for old ones.
- **File history and line history.** A *File History* view in the Source Control panel follows the active editor and
  lists every commit that touched the file, renames included. Select some lines and run `Show Line History` (editor
  context menu) to see only the commits that changed them. Click a commit to open its diff.
- **Contributors.** A *Contributors* view in the Source Control panel lists everyone who committed to the current
  branch, by number of commits. Expand a person to see their commits; click one for its files and diffs. The chart
  icon in its title or the Contributors button in the status bar (`Show Contributors Chart`) opens a bubble per
  person, sized by their commits, with a table of everyone's commits, share and lines added and deleted. Hover a
  bubble or a row for the details, and type in the search box to find someone by name or email (accents and case
  don't matter).
  - *One person's activity:* click a bubble or a row (or press Enter) to see their commits per month, first and last
    commit, lines added and deleted, the files they change most and their latest commits, each of which opens its
    files. Esc or `All contributors` goes back.
  - *Which repository:* the view follows the active editor. With several repositories open, the repository button in
    its title pins the one you want (and `Follow the active editor` unpins it).
  - *Same person, several identities:* hover a person and click the merge button (or right-click it and choose `Merge Into…`) to count their commits as
    someone else's. Identities with the same name and a different email are flagged with a merge button that joins
    them in one click, and the lightbulb in the view's title suggests likely duplicates (same name, same email user,
    GitHub `noreply` logins, similar names) for you to tick and merge together. In the chart, right-click a bubble or a
    row to merge it. Merges are stored in a private mailmap per repository, outside the repository, so nothing needs
    committing; the repository's own `.mailmap` still applies. `Edit Merged Identities` (in the view's `…` menu)
    opens that file, to undo a merge or fix one by hand.
- **Visual file history.** `Show Visual File History` (editor context menu, Explorer, or the icon in the File History
  view) puts every commit to a file on a timeline: one row per author, dots sized by the lines changed, and added and
  deleted lines underneath. Hover a dot for the commit, click it for its diff, or move between commits with the arrow
  keys. Hover an author to highlight their commits.
- **Revision navigation.** The ← and → buttons in the editor title step through the commits that changed the file,
  each as a diff; → from the newest commit returns to the working file.
- **Commit graph.** `Show Commit Graph` (the Graph button in the status bar, or the merge icon in the Source Control
  title) draws every branch, local and remote, in a full editor tab, in the spirit of Git Graph.
  - *Reading it:* colored lanes, with branch and tag badges in the color of their lane (local branches filled, remote
    ones tinted, tags neutral). Hover a message, author or badge for the full text. A row above HEAD shows your
    uncommitted changes. Choose all branches, local branches or the current branch, filter by message, author, ref or
    SHA, and scroll to load more. Drag the graph's edge to make it wider (double-click to reset).
    With many branches, the target button in the toolbar dims the commits outside the history of your HEAD and a floating
    button takes you back to your commit when it is out of view.
  - *Commit details:* click a commit (or press Enter; arrows move between rows) to open its message, author, parents and
    changed files inline. Each file opens its diff; right-click it to open it at that revision, compare it with the
    working file, open the working file, copy its path or restore it to that revision.
  - *Working from it:* right-click a commit (or Shift+F10) to create a branch or tag on it, check it out, cherry-pick
    it, revert it or reset the current branch to it. Right-click a badge to check out, merge into the current branch or
    delete it; checking out a remote branch creates the local branch that tracks it. Push any local branch (the first
    push sets its upstream), force push it with lease, or pull the current one. *Fetch into Local Branch* brings a
    branch you are not on up to date without switching to it (fast-forward only), from its badge or from the remote
    one's. If your local changes would be overwritten by a checkout, *Stash & Checkout* stashes them, switches and
    applies them again. The toolbar button fetches from all remotes. Deleting, force push and `reset --hard` ask first.
  - *Staying up to date:* commits, checkouts, fetches and branches created from the terminal show up on their own. Only
    the rows that changed are redrawn, so the scroll, the focused row and the open commit stay where they were.
  - *Stashes and worktrees:* stashes are rows on the commit they were made on (apply, pop or drop them from their
    menu). Branches checked out in another worktree carry a folder icon, a detached worktree gets its own badge, and
    you can open any of them in a new window.
  - *Always current:* it redraws by itself when HEAD, your uncommitted files or any branch, tag or stash changes,
    including fetches, pushes and branches made from the terminal. Turn on VS Code's `git.autofetch` to keep remote
    branches fresh in the background.

  Works the same on public and private repositories.
- **Compare.** `Compare Branches or Refs…` (the compare icon in the Source Control title) lists the files that differ
  between two branches, tags or commits (you can type any SHA), or between a ref and your working tree. Click a file for its diff; swap the sides from the view title.

Everything is localized in English and Spanish.

## Settings

| Setting | Default | |
|---|---|---|
| `gitLore.currentLine.enabled` | `true` | Show the blame of the current line. Also `Git Lore: Toggle Current Line Blame`. |
| `gitLore.graph.highlightCurrentBranch` | `false` | In the commit graph, dim the commits that are not in the history of your HEAD. Also the target button in the graph toolbar. |

The colors are themeable: `gitLore.currentLineForeground`, `gitLore.fileBlameForeground`, `gitLore.fileBlameBackground`.

For a commit graph that keeps remote branches fresh, enable VS Code's `git.autofetch` (and `git.autofetchPeriod`).

If you also enable VS Code's own blame (`git.blame.editorDecoration.enabled`), you will see the blame twice; keep one.

## Requirements

The built-in Git extension (it ships with VS Code). Git Lore uses the same `git` binary and repositories it has found.
It works in local folders and remote workspaces (SSH, WSL, containers).

## How it works

Git Lore runs `git` in your repository with the binary of the built-in Git extension. On its own it only reads (`blame`,
`log`, `show`, `diff`, `for-each-ref`, `stash list`, `worktree list`). It only changes your repository when you pick an
action in the commit graph (checkout, branch, tag, merge, cherry-pick, revert, reset, stash, restore a file, fetch,
push, pull),
and the destructive ones ask first. It sends nothing anywhere and has no telemetry.

## Zed

Zed extensions cannot add UI, but Zed's own Git Graph runs global tasks tagged `git-command` from its right-click menu,
under *Custom Commands*. [`zed/`](zed/) brings the Git Lore graph actions Zed lacks there:

- *On a branch or tag badge:* check out (a remote branch is fetched first; it creates the local one that tracks it or,
  if that exists, switches to it and fast-forwards it), merge into the current branch, fetch into a local branch without switching to it (fast-forward only), and delete (an unmerged branch, a
  remote branch or a tag asks first).
- *On a commit:* create a branch there, check it out detached, cherry-pick, revert, and reset the current branch to it
  (soft, mixed or hard; hard asks first, and it prints the command that undoes it).
- A checkout blocked by local changes offers to stash them, switch and apply them again.

Questions are answered in Zed's terminal. Needs Git (on Windows, Git for Windows: the script runs in its `sh`).

1. Copy `zed/lore.sh` to `~/.config/zed-lore/lore.sh` (on Windows, `%USERPROFILE%\.config\zed-lore\lore.sh`).
   On Windows, in PowerShell:

   ```powershell
   $d = "$env:USERPROFILE\.config\zed-lore"; New-Item -ItemType Directory -Force $d | Out-Null
   Invoke-WebRequest https://raw.githubusercontent.com/jlopez994/git-lore/main/zed/lore.sh -OutFile "$d\lore.sh"
   ```

   Keep its LF line endings: `sh` does not run it with CRLF. On macOS and Linux, make it executable (also when updating
   an existing copy): `chmod +x ~/.config/zed-lore/lore.sh`.
2. Add the entries of `zed/tasks.json` to your global tasks file (`zed: open tasks`; on Windows
   `%APPDATA%\Zed\tasks.json`), keeping the tasks you already have. Project tasks (`.zed/tasks.json`) do not show up in
   the Git Graph.

## Contributing

Issues and pull requests are welcome at <https://github.com/jlopez994/git-lore>. Run the tests with `npm test`.

Git Lore is an independent project. It is not affiliated with GitKraken or GitLens, and contains no code from them.
