import { afterEach, expect, it } from 'vitest'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'

const fixtures: string[] = []
afterEach(() => { fixtures.splice(0).forEach(path => { rmSync(path, { recursive: true, force: true }) }) })

const publish = (hostVersion: string, failInstall = false) => {
  const root = mkdtempSync(join(tmpdir(), 'vk-audiopad-publish-'))
  fixtures.push(root)
  for (const dir of ['scripts', 'bin', 'tmp', 'dist', 'node_modules']) mkdirSync(join(root, dir))
  for (const file of ['to-publish.sh', 'scripts/doctor.mjs', 'scripts/mcp-config.mjs', 'scripts/use-project-npm.sh']) {
    copyFileSync(new URL('../' + file, import.meta.url), join(root, file))
  }
  const node = process.versions.node
  writeFileSync(join(root, '.node-version'), node)
  writeFileSync(join(root, 'package.json'), JSON.stringify({
    packageManager: 'npm@11.2.3',
    engines: { node: '>=' + node + ' <' + (Number(node.split('.')[0]) + 1), npm: '11.2.3' }
  }))
  const stub = (name: string, body: string) => writeFileSync(join(root, 'bin', name), '#!/bin/sh\nset -eu\n' + body, { mode: 0o755 })
  stub('git', 'exit 0')
  stub('zip', 'exit 0')
  stub('docker', 'if [ "$1" = run ]; then mkdir -p dist/chrome_extension dist/firefox_extension; fi')
  stub('npm', `
case "$1" in
  --version) echo "$HOST_VERSION" ;;
  install)
    [ "$2" = --prefix ] && [ "$FAIL_INSTALL" = 0 ] || exit 1
    echo "$@" >> calls
    mkdir -p "$3/node_modules/.bin"
    printf '#!/bin/sh\\nHOST_VERSION=11.2.3 exec "%s/bin/npm" "$@"\\n' "$PWD" > "$3/node_modules/.bin/npm"
    chmod +x "$3/node_modules/.bin/npm"
    ;;
  ci) echo "$HOST_VERSION $1" >> calls ;;
  *) exit 2 ;;
esac`)
  const result = spawnSync('bash', ['to-publish.sh'], {
    cwd: root,
    env: {
      ...process.env,
      PATH: join(root, 'bin') + ':' + process.env.PATH,
      TMPDIR: join(root, 'tmp'),
      npm_execpath: join(root, 'unrelated-npm.js'),
      HOST_VERSION: hostVersion,
      FAIL_INSTALL: failInstall ? '1' : '0'
    },
    encoding: 'utf8'
  })
  expect(readdirSync(join(root, 'tmp'))).toEqual([])
  return { root, result }
}

it('restores host dependencies with the project npm when the host version differs', () => {
  const { root, result } = publish('11.21.3')
  expect(result.status, result.stdout + result.stderr).toBe(0)
  const calls = readFileSync(join(root, 'calls'), 'utf8').trim().split('\n')
  expect(calls).toEqual([expect.stringContaining('npm@11.2.3'), '11.2.3 ci'])
})

it('reuses a matching npm without downloading another copy', () => {
  const { root, result } = publish('11.2.3')
  expect(result.status, result.stdout + result.stderr).toBe(0)
  expect(readFileSync(join(root, 'calls'), 'utf8').trim()).toBe('11.2.3 ci')
})

it('keeps existing dependencies and output when npm preparation fails', () => {
  const { root, result } = publish('11.21.3', true)
  expect(result.status).toBe(1)
  expect(existsSync(join(root, 'node_modules'))).toBe(true)
  expect(existsSync(join(root, 'dist'))).toBe(true)
})
