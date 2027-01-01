// Gives opencode what Claude Code has: enabled plugins (skills, agents, MCP servers) and the
// user-scope MCP servers from ~/.claude.json. Reads Claude Code's own files, so it follows its
// installs, updates and on/off switches. CLAUDE.md and ~/.claude/skills opencode reads by itself.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Its scan is a Claude Code Workflow script, which opencode cannot run.
const SKIP = new Set(["claude-security@claude-plugins-official"]);

const json = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {});
const list = (dir) => (existsSync(dir) ? readdirSync(dir).sort() : []);

function markdown(file, root) {
	const [, head = "", body] = readFileSync(file, "utf8").match(/^(?:---\r?\n([\s\S]*?)\r?\n---\r?\n)?([\s\S]*)$/);
	return { meta: Bun.YAML.parse(head) ?? {}, body: body.replaceAll("${CLAUDE_PLUGIN_ROOT}", root) };
}

// plugin.json may name skill folders; a named folder is either one skill or a folder of skills.
function skillFiles(root) {
	const named = json(join(root, ".claude-plugin/plugin.json")).skills;
	const files = [named ?? "skills"].flat().flatMap((entry) => {
		const dir = resolve(root, entry);
		if (existsSync(join(dir, "SKILL.md"))) return [join(dir, "SKILL.md")];
		return list(dir).map((name) => join(dir, name, "SKILL.md"));
	});
	return files.filter(existsSync);
}

// shortcut: ${VAR} in a server's config is passed on as written; expand it here once an enabled plugin uses one.
function mcpServer({ command, args = [], env, url, headers, oauth }) {
	const server = url
		? { type: "remote", url, headers, oauth: oauth && { client_id: oauth.clientId, callback_port: oauth.callbackPort } }
		: { type: "local", command: [command, ...args], environment: env };
	return JSON.parse(JSON.stringify(server)); // drops undefined fields, which opencode's schema rejects
}

// Claude Code's tool limits, reduced to the one that matters most: may the agent change files.
function readOnly({ tools, disallowedTools }) {
	const edits = /\b(Write|Edit)\b/;
	// A bare "*" means every tool; the one in Bash(git diff:*) does not.
	const all = /(^|,)\s*\*/;
	return (tools && !all.test(tools) && !edits.test(tools)) || edits.test(disallowedTools);
}

// opencode disables the whole plugin when a transform throws, so a bad entry is logged and skipped.
function each(items, add) {
	for (const item of items) {
		try {
			add(item);
		} catch (error) {
			// Only a path is logged with the error: a server entry can hold secrets.
			console.error("[claude-plugins] entry skipped:", typeof item === "string" ? item : "", error);
		}
	}
}

export default {
	id: "claude-plugins",
	async setup(ctx) {
		const claude = join(homedir(), ".claude");
		// settings.machine.json reaches Claude Code through a shell alias on machines that have one.
		const enabled = {
			...json(join(claude, "settings.json")).enabledPlugins,
			...json(join(claude, "settings.machine.json")).enabledPlugins,
		};
		const installed = json(join(claude, "plugins/installed_plugins.json")).plugins ?? {};
		const skills = [];
		const agents = [];
		const servers = { ...json(join(homedir(), ".claude.json")).mcpServers };

		for (const [id, [{ installPath: root }]] of Object.entries(installed)) {
			if (!enabled[id] || SKIP.has(id)) continue;
			try {
				const mcp = json(join(root, ".mcp.json"));
				Object.assign(servers, mcp.mcpServers ?? mcp);
				// A plugin that ships its own opencode version registers its skills, commands and hooks itself.
				const native = list(join(root, ".opencode/plugins")).find((name) => name.endsWith(".js"));
				if (native) {
					await (await import(pathToFileURL(join(root, ".opencode/plugins", native)))).default.setup(ctx);
					continue;
				}
				each(skillFiles(root), (path) => skills.push({ path, ...markdown(path, root) }));
				const agentFiles = list(join(root, "agents")).filter((f) => f.endsWith(".md")).map((f) => join(root, "agents", f));
				each(agentFiles, (path) => agents.push(markdown(path, root)));
			} catch (error) {
				console.error(`[claude-plugins] ${id} skipped:`, error);
			}
		}

		await ctx.skill.transform((editor) =>
			each(skills, ({ path, meta, body }) => {
				const name = meta.name ?? basename(dirname(path));
				if (editor.get(name)) return;
				editor.add({
					id: name,
					name,
					path,
					content: body.replaceAll("${CLAUDE_SKILL_DIR}", dirname(path)),
					...(meta.description && { description: meta.description }),
					...(meta["disable-model-invocation"] && { autoinvoke: false }),
				});
			}),
		);
		await ctx.agent.transform((editor) =>
			each(agents, ({ meta, body }) =>
				editor.update(meta.name, (agent) => {
					agent.description = meta.description;
					agent.mode = "subagent";
					agent.system = body;
					if (readOnly(meta)) agent.permissions.push({ action: "edit", resource: "*", effect: "deny" });
				}),
			),
		);
		await ctx.mcp.transform((editor) =>
			each(Object.entries(servers), ([name, server]) => editor.set(name, mcpServer(server))),
		);
	},
};
