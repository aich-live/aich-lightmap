// Install the tarball outside the package scope to prevent a self-import.
// Copy only test sources into the temporary consumer.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const cwd = mkdtempSync(join(tmpdir(), 'lightmap-'))
const run = (...args) => execFileSync(process.execPath, args, { cwd, stdio: 'inherit' })
writeFileSync(join(cwd, 'package.json'), JSON.stringify({ private: true, type: 'module' }))
cpSync('test', join(cwd, 'test'), { recursive: true })
run(process.env.npm_execpath, 'install', '--ignore-scripts', '--offline', '--no-audit', '--no-fund',
  resolve(`aich-lightmap-${process.env.npm_package_version}.tgz`))
run('--test', 'test/kernel.test.js')
if (process.argv.includes('--bench')) run('test/bench.js')
