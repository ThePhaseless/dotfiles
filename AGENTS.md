# Dotfiles (chezmoi source)

This directory is the chezmoi **source**. Files in `~` are generated **targets**. Make every change here, then apply it; an edit made directly in `~` is lost on the next apply.

## Changing something

1. Edit the source file (see the name map below).
2. For shell files, run `zsh -n <file>` (or `sh -n` for `dot_env.tmpl` after `chezmoi execute-template < dot_env.tmpl`).
3. Run `chezmoi diff <target>` and confirm only your change shows up.
4. Run `chezmoi apply <target>` — always with explicit targets, see "Target drift".
5. Verify in a fresh shell: `env -u DOTENV_LOADED zsh -i -c '<check>'`. Done when the check prints the expected value in that fresh shell. For PATH or `~/.env` changes, done when `sh check-shells.sh` prints `PASS` on every machine you can reach. After editing a workflow in `home/dot_claude/workflows/`, run `node check-workflows.mjs`; done when no line prints `FAIL`. After editing the opencode bridge, run `bun check-opencode-bridge.mjs`; done when no line prints `FAIL`. After editing a plugin under `plugins/`, run `claude plugin validate .` and check `/mcp` lists it; done when both pass. Plugin changes reach machines only after a push.

Source name → target: `dot_x` → `~/.x`, `executable_` sets +x, `.tmpl` is a Go template (data from `.chezmoi.toml.tmpl`, helpers like `lookPath`), `create_` writes the target once and never overwrites it. The source state lives in `home/` (set by `.chezmoiroot`); every source name in this file is relative to it. Repo-only files (this one, `README.md`, `install.sh`, `check-shells.sh`, `check-workflows.mjs`, `check-opencode-bridge.mjs`, `chezmoi-auto-update.sh`, `.claude-plugin/`, `plugins/`) sit at the repo root, outside `home/`, so they are never applied. `home/.chezmoiignore` guards target paths that must never be tracked.

## Where a setting belongs

| Setting | File | Loaded by |
| --- | --- | --- |
| Env var or PATH entry for every shell and script | `dot_env.tmpl` → `~/.env` | `.zshenv` (all zsh), `.zprofile` (login zsh), `.bash_profile` / `.bashrc` / `BASH_ENV` (all bash), `.profile` (login sh) |
| Machine-specific value, PATH entry or secret | `~/.env.local` (untracked) | sourced at the end of `~/.env` |
| Shell loaders | `dot_zshenv`, `dot_zprofile`, `dot_profile`, `dot_bash_profile`, `dot_bashrc` | the shell; each only sources `~/.env` (plus `/etc/bashrc`, `~/.bashrc`) |
| Interactive zsh only (prompt, completions, hooks, keybinds) | `executable_dot_zshrc` | interactive zsh |
| zsh plugins | `dot_zsh_plugins.txt` | antidote, rebuilt when the file is newer than `~/.zsh_plugins.zsh` |
| Claude Code settings and global instructions, including the agent guide for working anywhere in `~` | `dot_claude/modify_settings.json` (modify template that holds the JSON and keeps the live file when it holds the same JSON in another key order; to save a change made in Claude, paste `~/.claude/settings.json` between its backticks), `dot_claude/CLAUDE.md` | Claude Code; omp also reads `~/.claude/CLAUDE.md` (in every directory, unlike `~/AGENTS.md`, which it never reads) and Claude plugins |
| omp settings | `dot_omp/private_agent/modify_private_config.yml` (modify template: keeps the local `modelRoles` block, written in omp's comment-free format) | omp |
| T3 Code server settings | `dot_t3/private_userdata/modify_private_settings.json` (modify template like the Claude one; T3 Code rewrites the target; after UI changes, copy them into its JSON by hand and keep its `claudeAgent` block, which machines with `~/.claude/settings.machine.json` get) | T3 Code |
| omp bridges for Claude plugin hooks | `dot_omp/private_agent/extensions/*.ts` | omp, auto-loaded from `~/.omp/agent/extensions/` |
| opencode bridge for Claude plugins and MCP servers | `dot_config/opencode/plugins/claude-plugins.js` | opencode, auto-loaded from `~/.config/opencode/plugins/`; after a change: `opencode service restart` |
| opencode settings | `dot_config/opencode/opencode.json` (`experimental.codemode_agents` lets its `execute` scripts start agents) | opencode; after a change: `opencode service restart` |
| Plasma panel stats: chart style and its one-time setup | `dot_local/share/ksysguard/sensorfaces/local.category/` (how RAM, network, CPU and disk are drawn), `dot_local/bin/executable_plasma-stats-panel` (adds the four widgets to the panel; run once per machine). The panel layout file `~/.config/plasma-org.kde.plasma.desktop-appletsrc` stays untracked: Plasma rewrites it and it holds screen IDs and the weather location | plasmashell; after a change: `systemctl --user restart plasma-plasmashell` |
| Claude Code + omp plugin owned by this repo (MCP server) | `plugins/<name>/` + `.claude-plugin/marketplace.json` (repo root, not applied) | Claude Code via marketplace `dotfiles` on GitHub after a push; omp via Claude's `installed_plugins.json` |

Anything installed into Claude Code must also work in omp and opencode: see "Claude Code and omp parity" and "opencode parity" in `home/dot_claude/CLAUDE.md` (`~/.claude/CLAUDE.md`) for what each loads, how to bridge hooks, and the current exceptions. Keep both sections current when you add, bridge or hide a plugin.

Rules for `~/.env`:

- Plain POSIX `sh`: bash, zsh and `sh` source it directly; any other shell can import it with `sh -c '. ~/.env; env -0'`.
- `DOTENV_LOADED` (unexported) makes re-sourcing in the same shell a no-op; child shells load it fresh.
- Every PATH entry goes through `_dotenv_path_prepend` (also usable in `~/.env.local`): it skips missing dirs and moves an existing entry to the front, so re-sourcing never duplicates. The list in `dot_env.tmpl` runs lowest priority first.
- Secrets and API keys go only in `~/.env.local`, which chezmoi creates from `create_dot_env.local.tmpl` once and never tracks. Edit `~/.env.local` directly.

## PATH order and mise

Every shell resolves in this order: whatever a parent put in front (venv, `node_modules/.bin`) → `~/.local/bin` → mise tools, Homebrew and the other `~` tool dirs → OS dirs.

- PATH and mise are set up once per environment: `~/.env` exports `DOTENV_PATH=1`, and children keep the PATH they inherit. `.zprofile`, `.bash_profile` and `.profile` unset it to rebuild after `/etc/profile`, whose macOS `path_helper` puts system dirs back in front.
- Interactive bash/zsh run `mise activate` from their rc file; any other shell that builds PATH gets `mise hook-env --force` from `~/.env`. `MISE_ACTIVATE_AGGRESSIVE=1` stops `activate` from ranking earlier PATH edits above mise's tools — mise does that only in a terminal.
- `_dotenv_local_bin_first` moves `~/.local/bin` just ahead of mise's first dir; `.zshrc` and `.bashrc` rerun it after mise's prompt and cd hooks.
- Tool order in `~/.config/mise/config.toml` is PATH order: a tool whose bin dir bundles another tool's binary (cursor-agent ships `node`) goes last.
- `check-shells.sh` runs without a terminal. After changing PATH or mise setup, also open a real terminal and compare `command -v node python3` in zsh and bash, at the prompt and after `cd` into a project with a mise config.

## Target drift

Tool installers (rustup, brew, etc.) append lines to targets such as `~/.zshenv` or `~/.bash_profile`. A bare `chezmoi apply` reverts them. Run `chezmoi diff` first; when it shows lines you did not write, port them into the source file (or `~/.env` / `~/.env.local`) before applying everything.

## Auto-update and git

- `.zshrc` runs `chezmoi-auto-update.sh` at most hourly, detached from the terminal (`setsid`, stdin `/dev/null`, `--no-tty`), so it can never stop on a prompt. It pulls and applies only when this repo is clean, so uncommitted work here pauses updates on this machine.
- It never overwrites a target edited in `~` since chezmoi last wrote it (Claude Code rewrites `~/.claude/settings.json`, omp rewrites `~/.omp/agent/config.yml`). If only `~` changed, it keeps the edit silently; if the repo changed that file too, it records a conflict.
- It is silent unless it applied something, found a conflict or skipped because this repo is dirty (that notice repeats every run until you commit). Then every shell started before it shows one line: at the next prompt, or right away if the shell sits idle at the prompt. Updated files come with a restart hint (`exec zsh` for shell files); conflicts name `dotfiles-resolve`, which walks each one: keep the `~` version (`chezmoi re-add`), take the repo version, or merge in Zed (VS Code without Zed; `[merge]` in `.chezmoi.toml.tmpl`, applied by `chezmoi init`), which asks before applying the merged result.
- State lives in `~/.local/state/chezmoi-auto-update/`: `log` (last run), `notice` and `conflicts`.
- `chezmoi add` / `chezmoi edit` auto-commit and auto-push (see `.chezmoi.toml.tmpl`). When editing files here directly, commit with plain `git` once the user asks.

## Machine quirks

- `/home` is a symlink to `/var/home`. `$PWD`, `$HOME` and paths baked into tools can differ by that prefix; compare paths resolved (`${path:A}` in zsh, `realpath` elsewhere).

## Python venvs

`autovenv` in `.zshrc` activates the nearest `.venv` above `$PWD` on every `cd` and deactivates it when leaving. A venv activated by hand stays active. `VIRTUAL_ENV_DISABLE_PROMPT=1` in `~/.env` keeps the `(.venv)` prefix out of the prompt.
