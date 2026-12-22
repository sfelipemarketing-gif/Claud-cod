/** npm run instalar-earshot: cria um ambiente Python isolado em dados/ferramentas/earshot, na versão revisada do Earshot (MIT). */
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { COMMIT, HOME, hasEarshot } from './earshot.ts'

const run = (c: string, a: string[]) => spawnSync(c, a, { stdio: 'inherit', windowsHide: true }).status === 0, die = (m: string) => { console.error('\n' + m); process.exit(1) }
const py = [['python3'], ['python'], ['py', '-3']].find(([c, ...a]) => spawnSync(c, [...a, '-c', 'import sys, venv; sys.exit(0 if sys.version_info >= (3, 10) else 1)'], { windowsHide: true }).status === 0)
if (!py) die('Preciso do Python 3.10 ou mais novo: https://www.python.org/downloads/')
if (spawnSync('git', ['--version']).status !== 0) die('Preciso do Git: https://git-scm.com/downloads')
mkdirSync(dirname(HOME), { recursive: true })
console.log(`Instalando em ${HOME} (cerca de 350 MB)…`)
const [c, ...a] = py!
if (!run(c, [...a, '-m', 'venv', HOME])) die('Não foi possível criar o ambiente Python. No Ubuntu: sudo apt install python3-venv')
if (!run(join(HOME, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'), ['-m', 'pip', 'install', '--disable-pip-version-check', `earshot @ git+https://github.com/Leonxlnx/earshot@${COMMIT}`]) || !hasEarshot()) die('A instalação não terminou. Verifique a internet e tente de novo.')
console.log('\nEarshot pronto. Para remover, apague a pasta acima.')
