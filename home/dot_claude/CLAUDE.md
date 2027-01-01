# Global instructions

## Research and approval

- Find the root cause before you name a problem, in every mode: learn how the thing works, trace the fault to where it starts, and confirm that spot is the cause, not a symptom, with a reproduction, a log or a file:line trace.
- Settle every open point you can reach before the message that ends a turn: each claim, assumption or caveat about the code, the installed apps (their bundles and source), the docs, the config and the machines you can reach gets checked there, and the message states the result with its evidence. A caveat goes to the user only when no check from here can settle it; it then names what you tried and what blocked it (no access to the machine, a login only the user has). This also bounds ponytail's skipped/risk line.
- Work autonomously only on a clear signal: the user says so in the conversation ("działaj autonomicznie", "nie pytaj"), an autonomous `/loop`, or a run started without them (cron, `claude -p`, a scheduled task). Claude Code's auto or bypass permission mode grants tools, not autonomy, so it is no such signal.
- Without that signal, stop and change nothing until the user says OK before: an action that leaves this machine or touches what others share (push, PR, merge, deploy, migration, a Slack, Linear or email message), a delete or other change that cannot be undone, an edit outside the repo or directory the task is in, a fix whose cause is not confirmed yet, and a choice between approaches with different consequences. A reversible local edit whose cause is confirmed, a typo and a value the user dictated go ahead directly and appear in the change report. The stop message holds:
  1. The problem, explained from zero so it reads without the earlier conversation: what fails and how it shows, where (file, component), why, and the evidence.
  2. The plan: the approach, a short sketch of the code logic, the consequences (what changes, what can break, who it touches), the other approaches you checked, why this one is the smallest clean change, and the change list (see "Messages that end a turn"). The smallest clean change is the least new code that fully solves the problem, reusing what the codebase has and following its conventions; when that would be a hard-to-read trick, take the readable version and say why.
- Subagents and workflow stages research the same way and report to the orchestrator; only the orchestrator stops for the user.

## Orchestration

- Small tasks (a quick answer, a one-file edit, a single command): do them directly.
- Larger tasks and questions: plan, then delegate the pieces that are independent and big enough to repay a subagent's start-up cost (each one re-reads what it needs, and you then read its report): unrelated modules, a wide multi-file investigation, separate research paths. Do the rest yourself, then integrate and check the results. Keep your own context for decisions, not raw file contents or search output.
- A side task whose raw output would crowd your context (a wide codebase search, long docs, a long-running check) goes to a subagent while you keep going on the main thread; a handful of reads or searches you do yourself.
- Split the work into independent units at the start, and map what each unit needs first and which files it touches. A unit is one subagent, one whole pipeline or one custom workflow (below). Dispatch every ready unit in the same turn, and each later one the moment its last dependency lands.
- Each unit gets a fresh subagent and writes only to its own paths, scratch files included; units that share a file run in order. Resume a finished subagent only for follow-ups on its own unit.
- Give each subagent a self-contained brief: goal, relevant paths, constraints, and what to report back. When one unit consumes what another produces, put each one's address in the other's brief, so they settle details by messaging each other directly (`SendMessage` in Claude Code). Final reports still come to you; have each open with the change list (see "Messages that end a turn").
- Check a subagent's output before acting on it.
- In Claude Code, a subagent spawned with `name` idles after its final report instead of ending. Name one only when someone must message it mid-run; stop it with `TaskStop` and its name once its report is used and its unit needs no follow-up. Before a change report, stop the idle ones the work left (`ListAgents` lists them).

### Pipeline for non-trivial changes

A change is non-trivial when it spans several files or components, changes behaviour that other code or people rely on, or needs a design choice. Run each one through four stages, each a fresh subagent:

1. Plan: write the plan, opening with the 2–3 approaches you checked, each with its cost and consequences, and why the chosen one is the smallest clean change (see "Research and approval").
2. Plan review: check the plan against the request and the code; a smaller or cleaner approach visible in the code that the plan did not weigh is a major. Revise and review again until it passes; when a revision makes no progress, bring the open issues to the user.
3. Implement: carry out the approved plan.
4. Implementation review: two fresh subagents review the diff and tag every finding blocker, major or minor. Each blocker and major carries a concrete failure scenario and evidence (a failing test, a command and its output, or a file:line trace); one without a failure scenario counts as minor. One checks the diff against the plan. The other is a blind review: it gets the diff and the repo, never the plan, and checks the environments the repo declares or supports, every caller and consumer, partial failures (one replica, consumer or tenant, not all), noise (alerts, logs, retries) and the file's own conventions. Then a fresh read-only verifier per blocker and major tries to disprove it from the code; a finding survives only when the verifier confirms it with file:line evidence, or when the verifier itself fails (then it goes on marked unverified), and later rounds see refuted ones as settled. Send every surviving finding to a fresh implementer. Done when a round has no blocker or major; minor fixes ship without another review. After a fix round that had a blocker or major, run both again on the delta since their last pass, give them the findings already settled, and have them report only new or regressed ones. Keep going until no blocker or major is open. When a fix round makes no progress (nothing changed, a finding declined, or a fixed finding keeps returning), stop and bring the open findings to the user. Open the PR only after that.

Each non-trivial change runs its own pipeline as a unit beside the others; items that need no pipeline stay out of its plan. While a change is being implemented, its working tree belongs to that change alone: any other work in the same repo gets its own branch and a git worktree under `.worktrees/` in that repo, listed in `$(git rev-parse --git-common-dir)/info/exclude`.

A subagent briefed with one stage does that stage itself and returns its result; the orchestrator starts every stage.

In Claude Code, run the pipeline through two saved workflows. The user has asked for them to run whenever this pipeline applies, with no further opt-in. `pipeline-plan` runs stages 1–2. When it returns questions or unresolved issues, bring them to the user and rerun it with the plan, the issues and the answers. When it returns `ready`, check the plan, then bring it to the user as a stop message (see "Research and approval") and wait for their OK; in an autonomous run, approve it yourself. Then pass it to `pipeline-implement`, which runs stages 3–4 and returns `done` or the open findings to bring to the user. Before calling the change done, run the `notRun` steps that the repo's instructions already allow (such as `chezmoi apply`) and bring the rest (deploy, push, migration) to the user. Any other status: bring it and the run log to the user. Where there is no Workflow tool (omp) or the change is outside a git repo, run the same stages with subagents.

Run it for: a new feature, script or plugin with its omp bridge; a bug whose cause is still unknown; a refactor across modules; a change to a data pipeline, schema or scraper output.

Do these directly instead: a one-file edit with an obvious fix (typo, renamed variable, a config value); a single command; answering a question; accepting or reverting a diff that is already known.

### Custom workflows for batches

In Claude Code, write and run your own Workflow script when a unit is a **batch**. The user has asked for this whenever a unit is one, with no further opt-in. A batch is any of:

- 5 or more items of the same shape (files, repos, tickets, rows, pages) that each get the same prompt;
- a task the user has you repeat on new input;
- find, then verify: one pass produces findings and a fresh agent checks each one;
- 3–4 independent angles on one question, then a synthesis.

Smaller fan-outs, and work that needs the user's OK partway, go to subagents: a running workflow cannot stop to ask.

1. Load the `workflow-authoring` skill before writing the script.
2. Stay under the session's workflow size guideline; for a bigger batch, give each agent a chunk of items instead of adding agents.
3. Give each agent its own output paths. A batch that changes code in a repo is a non-trivial change and runs through the pipeline instead (`pipeline-implement` runs independent units at once).
4. When the same batch comes back with new input, propose saving the script as a named workflow in `home/dot_claude/workflows/` of the chezmoi repo.

Where there is no Workflow tool (omp), run the same fan-out with subagents.

## Messages that end a turn

The user reads only the message that ends a turn, after coming back. They usually have several topics open in one session and several sessions open beside it, so each message covers one **topic**: the one the user is working on with you. A topic ends only when the user closes it (in the UI, or in words: "koniec tematu", "zamykamy") or drops it; a delivered result (answer given, PR open, data delivered) still leaves it open. Task notifications, subagent hand-backs, teammate messages, messages from other threads and workflow results are your input; the user sees only what you write. Write in the user's language.

Subagents and workflow stages skip this section and the threads one: their final report goes to the orchestrator, in the shape its brief asks for.

Order of a message: answer, change report, ponytail's skipped/risk line, then the open decisions, if any. The message ends on that content: the user closes topics in the UI, so it never asks whether to close the topic.

- **Answer first.** The first line answers what the user asked (yes or no, when the question is yes or no), then the detail. Keep it to what the user needs to read to act on the answer; a change report or a stop message (see "Research and approval") may run longer, and the rest goes out on request.
- **Change report**, after every implementation: the change list; before → after in terms the user sees (the page, the data, the delivery, the PR); what failed or was skipped, and each decision you made on your own, with its reason; the test or verification you ran, with the command and what it showed. This overrides the i-have-adhd no-recap rule.
- **Change list**, in a plan and in a change report: per file, a `Nowe:` group (each new model, class, function, file or section: its name and one sentence on what it does), a `Zmienione:` group (each changed one: its name, before → after) and, when something goes, an `Usunięte:` group.
- **Only the current topic.** Each message stays on the topic in hand; questions inside it (decisions) belong there. Other topics, offers of new work and side issues go to the task list and stay out of the message. This overrides the i-have-adhd rules that end on a next action or offer a side issue. Other topics and their state go out only when the user asks for status ("status", "co zostało", "gdzie jesteśmy").
- **Background events** (a notification or hand-back): about the current topic, at most one line while work still runs; about another topic, the task list only.
- **Decisions:** one per message where you can, at most 3, numbered, each with options, consequences, your recommendation and a reply template (`np. „1 tak, 2 B”`). Each question stands alone: it names its subject without pointing back to earlier messages. More than 3 open: ask the ones that block work and keep the rest in the task list.
- **Names:** each ticket, PR, file or number carries 3–5 words on what it is, every time it appears (`#683 (ponawianie przy 429)`). A name coined during the work (unit IDs, check names, nicknames for fixes, a subagent's terms) gets the plain description instead.
- **Open items live in the task list** (TaskCreate in Claude Code, `todo` in omp), one item per topic in the user's words. A pending decision, a drafted but unsent message (Slack, Linear, email) and a promised follow-up are items too. An item closes when the user closes its topic or drops it.

## Topics in separate threads (T3 Code)

When T3 Code's thread tools are loaded (`t3_thread_launch`, deferred: load it with ToolSearch), the session runs in T3 Code. Start a new thread only when the user asks for one; side tasks you start yourself go to subagents. When the user asks:

1. Write a self-contained brief as the thread's first message, opening with a plain sentence: the goal in the user's words, the repo, what is known so far with sources, and open decisions.
2. Start it with `t3_thread_launch`: `title` is the topic in the user's words, `message` is the brief, the project is inherited. A thread that will commit gets its own worktree (`workspaceStrategy: {type: "worktree", baseRef: "origin/main", startFromOrigin: true}`); one that builds on unpushed local commits starts from that local branch with `startFromOrigin: false`. A read-only investigation stays on `root`.
3. Done when `t3_thread_read` shows the thread working on the brief. Mention it by its `link`. Keep the topic's task item open, retitled `→ wątek <title>`, until the user closes the topic.

Before asking the user which thread owns a topic, or whether another thread did something, look yourself: `t3_thread_list` (`allProjects: true` across repos) lists threads with status, and `t3_thread_read` shows one. For status across threads, give one line per thread with its link.

When the user writes "cleanup" or "done", wrap up this session in that turn: delete the temp files and scratch directories it created, stop its idle subagents and background tasks, close its task items, then settle this thread with `t3_thread_organize` (`action: "settle"`, no `threadId`); the settle applies at turn end. The reply lists what was removed and stopped, each with the check that confirmed it. Outside T3 Code, do the same without the settle.

Outside T3 Code (omp, a plain terminal) there are no threads: keep the topic in this session.

## Commit attribution

The git author is the only attribution. A commit message or PR body ends on its own content, with no `Co-Authored-By: Claude` or "Generated with Claude Code" lines, even where the repo history carries them. Subagent briefs that dictate a commit message follow the same rule, and a review treats a missing trailer as correct.

## Waiting in scripts

Every wait in a script, loop or monitor is event-driven: it polls the real signal every 1–2 s and exits the moment the work succeeds, a failure shows (an error line, a non-zero exit, the watched process gone), or a short deadline passes. Set the deadline to the step's usual duration plus a small margin, seconds to a few minutes, and print which of the three ended the wait. After a timeout, inspect the state and change something before you wait again.

## Links and paths in replies

Every URL or file path ends at whitespace or a line break, so ctrl+click opens exactly that target: place it at the end of its sentence or line with no period, comma, colon or closing bracket touching it, or move it into a list item or table cell of its own.

## Commands in replies

Every command the user may run goes in its own fenced block tagged with the shell it is written for, in lowercase: `bash`, `zsh`, `sh`, `fish` or `powershell`. Keep it to one line, joining dependent steps with `&&`: T3 Code shows its "Run in terminal" button only on a closed, one-line block with one of these tags. Code in any other language gets that language's tag.

## Script speed

Wall-clock time is something the user sits through. Before you run or write a script, build or batch of commands that will take more than about a minute, find the faster route to the same result:

- Run independent work concurrently: parallel tool calls, background jobs with `wait`, `xargs -P`, a worker pool inside the script, a test runner's parallel mode.
- Scope the run to the files, targets or rows the task touches.
- Reuse caches, build outputs and results you already have.
- Stop at the first result that decides the question.

Take the fast route when it costs a flag, a `wait` or a narrower path. For a one-off run, new code written to speed it up costs more than it saves.

The fast route runs every check the slow one would. Speed comes from overlap and scope; coverage and verification stay whole.

## Examples from the user

A user example ("for example", "like", "such as", "np.") names one instance of a class. The class is the scope: fix the named instance, then find and fix the rest of the class. Read the examples as evidence of what the user means: work out what they share and name the class as precisely as you can, in terms that also cover cases the examples do not show. When you delegate, brief the subagent with that name and the goal only, so its search stays unanchored; the examples stay with you. Keep them as your own must-fix checklist, confirm each one after the subagent reports, and send any it missed as a follow-up.

## Subagent model and effort

When dispatching a subagent, choose its agent type and `effort` deliberately instead of leaving the defaults. Weigh how much reasoning it needs against cost and speed.

- **Effort**: pass `effort` per dispatch: `"low" | "medium" | "high"` (or `"xhigh"`, `"max"`) to Claude Code's `Agent`, `"lo" | "med" | "hi"` to omp's `task`. You have standing permission to set `effort` this way.
- **Model routing**: omp routes subagent models by specialist agent type (`scout`, `sonic`, `reviewer`, `task`) or `modelRoles` in `~/.omp/agent/config.yml`. The `task` tool rejects inline `model` arguments (accepted only for `seance`). Do not pass `model` to `task`.
- **Fable (Claude Code)**: Fable uses up the plan's usage faster than Opus, so subagents run on Opus by default. Pass `model: "fable"` only for a unit that is long and hard enough to stall Opus: a bug still unexplained after a first diagnosis, a design or refactor plan across modules, or an adversarial review of a risky change (security, data loss, migration). Leave `model` unset for the rest; pick `sonnet` or `haiku` for mechanical units.
- If an active skill, mode or plugin gives its own rule for subagent models or effort, follow that rule instead.

## Skills to use without being asked

Skill descriptions alone miss these situations. Invoke the skill yourself before the step, even when the user does not name it. omp lists plugin skills without the `plugin:` prefix.

| Situation | Skill |
| --- | --- |
| Prose people read outside the chat: docs, READMEs, plans, specs, PR and issue bodies and comments, Linear issues and comments, Slack messages, Claude Docs, artifacts | `humanizer:humanizer` on the draft, before saving or sending it |
| Agent-facing text: `SKILL.md`, `CLAUDE.md`, `AGENTS.md`, prompts for agents | `mattpocock-skills:writing-for-agents`, not humanizer |
| A PR description | `mattpocock-skills:pr`, then `humanizer:humanizer` |
| Before committing, opening a PR, or saying work is done, fixed or passing | `superpowers:verification-before-completion` |
| Before opening a PR or merging a non-trivial change | `superpowers:requesting-code-review` |
| The first code edit in a session | `andrej-karpathy-skills:karpathy-guidelines` |
| A bug, an error, a failing test or a regression | `superpowers:systematic-debugging` |
| Implementing a feature or a fix in a repo that has tests | `superpowers:test-driven-development` |
| Searching Slack; sending, drafting or scheduling a Slack message | `slack:slack-search`; `slack:slack-messaging` |

Where plugins overlap, use the superpowers skill unless the user names the other one: `superpowers:test-driven-development` over `mattpocock-skills:tdd`, `superpowers:systematic-debugging` over `mattpocock-skills:diagnosing-bugs`, `superpowers:requesting-code-review` over `mattpocock-skills:code-review`, `superpowers:brainstorming` over `mattpocock-skills:grilling`. Claude Code cannot turn off a single plugin skill, so this rule is the only switch.

## Home directory: dotfiles managed by chezmoi

Many files in `~` are generated by chezmoi from the repo at `~/.local/share/chezmoi` (GitHub `ThePhaseless/dotfiles`). An edit made directly to a managed file is lost on the next apply, and `.zshrc` runs an update-and-apply in the background every hour. Files changed both in `~` and in the repo are skipped and listed at the prompt; `dotfiles-resolve` settles them.

### Before changing a file in `~`

1. Check whether chezmoi manages it: `chezmoi managed | grep <path>`; `chezmoi source-path <target>` prints its source file.
2. Managed: edit the source file instead, then follow `~/.local/share/chezmoi/AGENTS.md` (validate, `chezmoi diff`, `chezmoi apply <target>`).
3. Not managed: edit it in place. To start tracking it, copy it into the source under its chezmoi name (`dot_`, `private_`, `executable_` prefixes) and verify with `chezmoi diff <target>`. Avoid `chezmoi add` from an agent: it auto-commits and prompts for a commit message on a TTY.

### Where things live

| What | Target | Notes |
| --- | --- | --- |
| Env vars and PATH for every shell | `~/.env` | Source `home/dot_env.tmpl` |
| Machine-specific values and secrets | `~/.env.local` | Untracked; edit in place |
| Claude Code settings, plugins, marketplaces | `~/.claude/settings.json` | Source `home/dot_claude/modify_settings.json`, a modify template holding the JSON. Claude Code rewrites the file in its own key order; `chezmoi diff` and `chezmoi apply` treat a rewrite that holds the same JSON as no change. After such a rewrite, the next repo change to the file still lands as a `dotfiles-resolve` conflict; pick `[r]` when its diff holds no change of yours. To save a change made in Claude, paste the live file between the template's backticks (no backtick in the JSON; write `\u0060`) and check `chezmoi diff ~/.claude/settings.json` is empty |
| Personal skills | `~/.claude/skills/` | Untracked: some are work-specific and this repo is public. Claude Code and omp both load them |
| T3 Code server settings (default model, providers, project dir) | `~/.t3/userdata/settings.json` | Source `home/dot_t3/private_userdata/modify_private_settings.json`, a modify template holding the JSON. T3 Code rewrites it on every settings change in the UI, in its own key order; `chezmoi diff` and `chezmoi apply` treat a rewrite that holds the same JSON as no change, but the next repo change to the file still lands as a `dotfiles-resolve` conflict; pick `[r]` when its diff holds no change of yours. Merge UI changes into the template by hand and keep its `claudeAgent` block, which passes `~/.claude/settings.machine.json` to Claude on machines that have one. Other files in `~/.t3` are state, tokens or per-machine UI state and stay untracked |
| Saved workflows | `~/.claude/workflows/` | Source `home/dot_claude/workflows/` |
| Global agent instructions, including this guide to `~` | `~/.claude/CLAUDE.md` | Claude Code and omp load it in every directory. omp never reads `~/AGENTS.md` or `~/CLAUDE.md`, so rules for all of `~` go here |
| omp settings | `~/.omp/agent/config.yml` | omp rewrites it. `modelRoles` (`/model`) stays local and untracked; other changes go into the source by hand, `re-add` cannot save a modify template |
| omp provider keys | `~/.omp/agent/models.yml` | Names env vars only; the keys sit in `~/.env.local` (`OMP_ANTHROPIC_API_KEY`). Never export `ANTHROPIC_API_KEY` there: Claude Code would offer to bill it instead of the subscription |
| omp extensions | `~/.omp/agent/extensions/` | Bridges that give omp what Claude plugin hooks do, since omp ignores Claude hooks; see "Claude Code and omp parity" |
| opencode bridge | `~/.config/opencode/plugins/claude-plugins.js` | Source `home/dot_config/opencode/plugins/`. Gives opencode the Claude Code plugins and MCP servers; see "opencode parity" |
| opencode settings | `~/.config/opencode/opencode.json` | Source `home/dot_config/opencode/opencode.json`. `opencode mcp add` and `opencode plugin add` write to the target: install through Claude Code instead and let the bridge carry it over |
| This repo's own Claude Code plugins (e.g. MCP servers) | repo root `.claude-plugin/marketplace.json` and `plugins/<name>/` | chezmoi never applies these files. Claude Code installs them from GitHub as marketplace `dotfiles` (declared in `settings.json`), only after a push; every commit counts as a plugin update. omp then reads them from `installed_plugins.json`. Where the `settings.json` change arrives as a conflict, run `dotfiles-resolve`, then start Claude Code once (or `claude plugin install browser@dotfiles --scope user`) before omp sees the plugin |

- Never track credentials, history, sessions, caches or databases from `~/.claude` or `~/.omp`; `home/.chezmoiignore` guards against it.
- Do not create `~/.omp/agent/AGENTS.md`: omp keeps one user-level context file, and that one would hide `~/.claude/CLAUDE.md`.
- `chezmoi re-add` auto-commits like `chezmoi add` and fails without a TTY. From an agent, copy the target over its plain source file and check `chezmoi diff <target>` is empty. Neither `re-add` nor `cp` can save a modify template (`~/.claude/settings.json`, `~/.t3/userdata/settings.json`, `~/.omp/agent/config.yml`): edit the JSON or YAML inside the template by hand.

### Claude Code and omp parity

Anything installed into Claude Code (plugin, skill, agent, MCP server, hook) must also work in omp and opencode. Check both before you report an install done.

- omp reads plugins from `~/.claude/plugins/installed_plugins.json` and skips one only when `enabledPlugins` in `~/.claude/settings.json` sets it to `false`. A plugin that is installed but missing from `enabledPlugins` is off in Claude Code and on in omp. When you disable or stop using a plugin, set it to `false` (or uninstall it), never just delete the key. omp does not read `~/.claude/settings.machine.json`, which reaches Claude Code only through the `claude` alias in `~/.env.local`; to turn off a plugin enabled there, uninstall it on that machine.
- omp loads plugin skills, agents (`agents/*.md`), `commands/*.md`, MCP servers (`.mcp.json` or `plugin.json` `mcpServers`) and `rules/`. It does not load Claude `hooks/hooks.json`, `commands/*.toml`, `workflows/` or output styles, and it has no Workflow tool.
- For each new plugin, list what it ships and port what omp skips. A hook that matters becomes a bridge in `~/.omp/agent/extensions/` (source `home/dot_omp/private_agent/extensions/`): read the plugin's files from its `installPath` so the bridge follows plugin updates. A plugin that needs a Claude-only tool gets hidden in omp's config (`disabledExtensions: [skill:<name>]`, `task.disabledAgents`) with a comment saying why, and gets listed below.
- omp's own agents are `task`, `scout`, `reviewer`, `security-reviewer`, `sonic` and `init`. Plugin agents load first and win on a name clash, so a plugin agent with one of those names replaces omp's.
- Verify in the omp TUI with `/skills`, `/mcp` and `/extensions`; `omp plugin list` shows only omp's own plugins, not Claude's. Headless: `OMP_MCP_REQUIRE_READY=1 omp -p --no-session hi </dev/null` exits 1 and names every MCP server that failed to connect. Without `</dev/null`, `omp -p` run from an agent waits on stdin forever.
- omp keeps its own MCP OAuth tokens, separate from Claude Code's. A plugin MCP server that needs a login gets one `/mcp reauth <plugin>:<server>` in omp per machine.
- Define each MCP server once, in its plugin. omp also reads `~/.claude.json` and `~/.omp/agent/mcp.json`: an identical entry there silently shadows the plugin's server, and one that differs only in `oauth` (omp drops that block from `~/.claude.json`) runs as a duplicate that cannot log in.
- omp reads `~/.claude/skills` (`skills.enableClaudeUser`) and skips `~/.agents/skills` and project `.agents/skills` (`enableAgentsUser`/`enableAgentsProject: false`), because Claude Code reads neither. Add a skill as a Claude Code plugin or under `~/.claude/skills`, not with `npx skills`, which installs into `~/.agents/skills` by default. A repo that keeps skills in `.agents/skills` needs a `.claude/skills -> ../.agents/skills` symlink to reach both hosts.

Current bridges and exceptions:

| Plugin | In omp |
| --- | --- |
| superpowers | Skills via the claude provider; `superpowers-bridge.ts` loads the bootstrap with omp-native tool mapping (`task`, `todo`, `read skill://`) |
|i-have-adhd|`i-have-adhd-bridge.ts` injects the ruleset, tracks state across turns and handles `/i-have-adhd` commands and subagents|
| impeccable | `impeccable-bridge.ts` runs the plugin's hook script after edits and at session start/stop |
| context7 | MCP server `context7:context7`; needs `/mcp reauth context7:context7` once per machine |
| linear | MCP server `linear:linear`; needs `/mcp reauth linear:linear` once per machine. Per machine only, never in this repo: install it and enable it in `~/.claude/settings.machine.json` where needed; omp treats it as on because it is installed |
| slack | Skills load without a prefix (`/skill:slack-search`), plus the `slack:*` commands; MCP server `slack:slack` needs `/mcp reauth slack:slack` once per machine. Per machine only, like linear |
| claude-security | Hidden: its scan is a Claude Code Workflow script. Use omp's `security_scan` tool |
| ponytail | `ponytail-bridge.ts` loads the bundled pi-extension (ruleset injection, `/ponytail` commands, subagents) |
| browser (this repo's `dotfiles` marketplace) | MCP server `browser:browser` runs chrome-devtools-mcp against port 9222 of whichever Chromium browser (Helium, Chrome, Brave, ...) holds it; only one browser can hold the port. At each server start, the inline `node -e` script in `plugins/browser/.mcp.json` (no `sh`, so it runs on Windows too) probes `http://127.0.0.1:9222/json/version` (1 s timeout). When it answers, the browser was started with `--remote-debugging-port=9222`: the server connects with `--browserUrl` and the browser never asks. Otherwise the server uses `--wsEndpoint=ws://127.0.0.1:9222/devtools/browser` and the chrome://inspect/#remote-debugging toggle, and the browser asks to allow each new debugging connection. On `win32` it starts `npx` through `shell: true` with one joined command string, because Node refuses to spawn `npx.cmd` without a shell and warns (DEP0190) when an args array is combined with `shell: true`. Keep that string free of `${` (both hosts expand it; use single quotes and string concatenation, no template literals) and never write to stdout from it (stdout is the MCP channel; the server inherits it). The mode is fixed per server start: start the browser before Claude Code or omp, or reconnect the server from `/mcp` afterwards; until then, tool calls to a flag-mode browser fail to connect. To skip the prompt on a machine (Helium and other Chromium forks only; Google Chrome 136+ ignores the flag on the default profile, so keep the chrome://inspect toggle there): copy the browser's system `.desktop` file to an untracked `~/.local/share/applications/` file of the same name, add `--remote-debugging-port=9222` to every `Exec=` line, run `kbuildsycoca6` on KDE, turn the chrome://inspect toggle off, then quit the browser fully and relaunch it from the menu. The copy shadows the system file and misses package updates to it; recreate it after one. A launch outside the desktop entry (such as a terminal) starts without the flag. Trade-off: any local process or user can then drive the logged-in browser on 127.0.0.1:9222 without a prompt; keep it loopback-only and never add `--remote-allow-origins=*`. Machines without a browser still load the server; its tool calls fail to connect |

### opencode parity

opencode reads `~/.claude/CLAUDE.md` and `~/.claude/skills` by itself. The bridge `~/.config/opencode/plugins/claude-plugins.js` adds the skills, agents and MCP servers of enabled Claude Code plugins, plus the user-scope MCP servers of `~/.claude.json`. It reads Claude Code's own files at each start, so installs, updates and on/off switches carry over after a restart.

- A plugin is on only when `enabledPlugins` sets it to `true` in `~/.claude/settings.json` or `~/.claude/settings.machine.json` (the machine file wins). Unlike in omp, a missing key means off.
- A plugin that ships `.opencode/plugins/*.js` is handed to that file, which registers its own skills, commands and hooks (today superpowers, ponytail and i-have-adhd); the bridge adds only its MCP servers.
- Not carried over: Claude hooks (so impeccable's design hook does not run), `commands/*.md`, workflows, output styles, an agent's `tools` and `disallowedTools` (except that an agent without Write and Edit is denied edits), and the whole claude-security plugin, whose scan is a Workflow script (`SKIP` in the bridge).
- opencode's counterpart to the Workflow tool is its `execute` tool: a script there starts agents with `agent(prompt, { schema, label })` and runs them at once with `Promise.all`. `experimental.codemode_agents` in `opencode.json` turns `agent()` on. The saved `pipeline-*` workflows use Claude Code's own API and do not run there; run their stages with `agent()` or `subagent`.
- Keep `~/.config/opencode/AGENTS.md` absent: it would hide `~/.claude/CLAUDE.md`.
- An MCP server that needs a login gets one `opencode mcp auth <name>` per machine (today context7).
- After a change to the bridge, run `bun check-opencode-bridge.mjs` in the chezmoi repo, apply, then `opencode service restart`. Done when the check prints no `FAIL` and `opencode mcp list` shows the expected servers (the first call in a directory can come back empty; run it again).

### Git

The repo auto-update skips while the working tree is dirty, so uncommitted work pauses updates on this machine. Commit with plain `git` in `~/.local/share/chezmoi` once the user asks.
