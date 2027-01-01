#!/usr/bin/env bun
// Offline test for home/dot_config/opencode/plugins/claude-plugins.js against a fake home.
// Repo-only: never applied by chezmoi. Usage: bun check-opencode-bridge.mjs   (exit 1 on any FAIL)
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

// Bun's homedir() ignores a HOME set at runtime, so the test runs in a child that starts with the fake one.
if (!process.env.BRIDGE_TEST) {
  const home = mkdtempSync(join(tmpdir(), 'opencode-bridge-'))
  const env = { ...process.env, HOME: home, USERPROFILE: home, BRIDGE_TEST: '1' }
  const { exitCode } = Bun.spawnSync([process.execPath, import.meta.path], { env, stdio: ['ignore', 'inherit', 'inherit'] })
  rmSync(home, { recursive: true })
  process.exit(exitCode ?? 1)
}
const HOME = homedir()
const write = (path, data) => {
  mkdirSync(dirname(join(HOME, path)), { recursive: true })
  writeFileSync(join(HOME, path), typeof data === 'string' ? data : JSON.stringify(data))
}
let failed = false
const check = (name, ok) => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); failed ||= !ok }

const oauth = { type: 'http', url: 'https://x.test', oauth: { clientId: 'c' } }
// plugin name -> its .mcp.json; each plugin also ships the skill <name>-skill
const plugins = {
  broken: '{ not json',
  on: { mcpServers: { rejected: { command: 'a' }, oauth } },
  off: { mcpServers: { off: { command: 'a' } } },
  unlisted: { mcpServers: { unlisted: { command: 'a' } } },
  machine: { mcpServers: { machine: { command: 'a' } } },
  flat: { flat: { command: 'a', args: ['b'] } },
}
for (const [name, mcp] of Object.entries(plugins)) {
  write(`p/${name}/.mcp.json`, mcp)
  write(`p/${name}/skills/${name}-skill/SKILL.md`,
    `---\nname: ${name}-skill\n${name === 'on' ? 'disable-model-invocation: true\n' : ''}---\nrun \${CLAUDE_SKILL_DIR}/x`)
}
write('p/on/agents/bad.md', '---\nname: [\n---\n')
write('p/on/agents/helper.md', '---\nname: helper\ndescription: d\n---\nrun ${CLAUDE_PLUGIN_ROOT}/x')
write('p/on/agents/reader.md', '---\nname: reader\ntools: Read, Bash(git diff:*)\n---\n')
write('p/on/agents/full.md', '---\nname: full\ntools: ["*"]\n---\n')
write('p/on/agents/reviewer.md', '---\nname: reviewer\ndisallowedTools: [Write, Edit]\n---\n')
write('p/on/agents/writer.md', '---\nname: writer\ntools: Read, Edit\n---\n')
write('.claude/plugins/installed_plugins.json',
  { plugins: Object.fromEntries(Object.keys(plugins).map(name => [name, [{ installPath: join(HOME, 'p', name) }]])) })
write('.claude/settings.json', { enabledPlugins: { broken: true, on: true, off: false, flat: true } })
write('.claude/settings.machine.json', { enabledPlugins: { machine: true } })
write('.claude.json', { mcpServers: { user: { command: 'a' } } })

const skills = {}, agents = {}, servers = {}, logged = []
console.error = (...args) => logged.push(args.join(' '))
try {
  const bridge = (await import('./home/dot_config/opencode/plugins/claude-plugins.js')).default
  await bridge.setup({
    skill: { transform: async f => f({ get: id => skills[id], add: skill => { skills[skill.id] = skill } }) },
    agent: { transform: async f => f({ update: (name, fn) => fn(agents[name] = { permissions: [] }) }) },
    mcp: { transform: async f => f({ set: (name, s) => { if (name === 'rejected') throw new Error('bad'); servers[name] = s } }) },
  })
} catch (error) { check(`setup() does not throw: ${error}`, false) }

const on = skills['on-skill']
check('enabled plugin loads its skill, agent and server', on && agents.helper && servers.oauth)
check('disabled plugin stays off', !skills['off-skill'] && !servers.off)
check('unlisted plugin stays off', !skills['unlisted-skill'] && !servers.unlisted)
check('plugin enabled in settings.machine.json loads', skills['machine-skill'] && servers.machine)
check('flat .mcp.json loads', servers.flat?.command.join() === 'a,b')
check('user server from ~/.claude.json loads', servers.user)
check('oauth without callbackPort has no undefined field', Object.keys(servers.oauth?.oauth ?? {}).join() === 'client_id')
check('broken .mcp.json is skipped and logged', !skills['broken-skill'] && logged.some(l => l.includes('broken skipped')))
check('a server opencode rejects leaves the others', !servers.rejected && servers.oauth && servers.user && servers.flat)
check('${CLAUDE_SKILL_DIR} becomes the skill directory', on?.content === `run ${join(HOME, 'p/on/skills/on-skill')}/x`)
check('${CLAUDE_PLUGIN_ROOT} becomes the plugin directory', agents.helper?.system === `run ${join(HOME, 'p/on')}/x`)
check('an unreadable agent file is logged by path and leaves the others', logged.some(l => l.includes('bad.md')) && agents.helper && on)
const denied = Object.keys(agents).filter(name => agents[name].permissions.some(p => p.action === 'edit' && p.effect === 'deny'))
check('only agents without Write and Edit are denied edits', denied.join() === 'reader,reviewer' && agents.writer && agents.full)
check('disable-model-invocation gives autoinvoke false', on?.autoinvoke === false && !('autoinvoke' in (skills['flat-skill'] ?? {})))
process.exit(failed ? 1 : 0)
