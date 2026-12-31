import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import process from 'node:process'

const root = resolve(import.meta.dirname, '..')
const migrationOnly = process.argv.includes('--migrate-only')
const frontendOnly = process.argv.includes('--frontend-only')
const unknownArgs = process.argv.slice(2).filter((arg) => !['--migrate-only', '--frontend-only'].includes(arg))

if (unknownArgs.length || (migrationOnly && frontendOnly)) {
  process.stderr.write('Gunakan: npm run build [-- --frontend-only] atau npm run db:migrate\n')
  process.exit(2)
}

function run(command, args, label) {
  process.stdout.write(`\n== ${label} ==\n`)
  const result = spawnSync(command, args, {
    cwd: root,
    env: process.env,
    stdio: 'inherit',
    windowsHide: true,
    shell: process.platform === 'win32' && command.toLowerCase().endsWith('.cmd'),
  })

  if (result.error) throw new Error(`${label} gagal dijalankan: ${result.error.message}`)
  if (result.status !== 0) throw new Error(`${label} gagal dengan kode ${result.status ?? 'tidak diketahui'}.`)
}

function npm(args, label) {
  const npmCli = process.env.npm_execpath
  if (npmCli && existsSync(npmCli)) {
    run(process.execPath, [npmCli, ...args], label)
    return
  }
  run(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, label)
}

function findPhpCli() {
  const candidates = [
    process.env.PHP_CLI,
    'php',
    ...(process.platform === 'win32'
      ? ['C:\\xampp\\php\\php.exe']
      : ['/www/server/php/84/bin/php', '/www/server/php/83/bin/php', '/www/server/php/82/bin/php', '/usr/bin/php', '/usr/local/bin/php']),
  ].filter(Boolean)

  for (const candidate of [...new Set(candidates)]) {
    const probe = spawnSync(candidate, ['-v'], { cwd: root, stdio: 'ignore', windowsHide: true })
    if (!probe.error && probe.status === 0) return candidate
  }
  throw new Error('PHP CLI tidak ditemukan. Tambahkan PHP ke PATH atau set PHP_CLI ke lokasi php.exe.')
}

try {
  if (!frontendOnly) {
    const phpCli = findPhpCli()
    run(phpCli, [resolve(root, 'database/run_migration_dpk.php')], 'Bootstrap database Visitin')
    run(phpCli, [resolve(root, 'database/run_build_migrations.php')], 'Migrasi skema DB Visitin')
  }

  if (!migrationOnly) {
    const lockPath = resolve(root, 'frontend/package-lock.json')
    const dependencyMarkerPath = resolve(root, 'frontend/node_modules/.visitin-lock-hash')
    const lockHash = createHash('sha256').update(readFileSync(lockPath)).digest('hex')
    const dependenciesReady = existsSync(resolve(root, 'frontend/node_modules'))
      && existsSync(dependencyMarkerPath)
      && readFileSync(dependencyMarkerPath, 'utf8').trim() === lockHash

    if (dependenciesReady) {
      process.stdout.write('\n== Dependency frontend sudah sesuai lockfile ==\n')
    } else {
      npm(['--prefix', 'frontend', 'ci'], 'Memasang dependency frontend')
      writeFileSync(dependencyMarkerPath, `${lockHash}\n`)
    }
    npm(['--prefix', 'frontend', 'run', 'build'], 'Build React ke frontend/dist')
  }

  process.stdout.write(migrationOnly
    ? '\nMigrasi Visitin selesai.\n'
    : frontendOnly
      ? '\nBuild frontend selesai. Tidak ada navigasi atau perpindahan halaman browser.\n'
      : '\nBuild Visitin selesai. Tidak ada navigasi atau perpindahan halaman browser.\n')
} catch (error) {
  process.stderr.write(`\n${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
}
