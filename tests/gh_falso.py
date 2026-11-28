#!/usr/bin/env python3
# "gh" de mentira para os testes da nuvem: login pelo navegador (código de uso único), conta, setup-git, criar e listar
# repositórios (repositórios "bare" numa pasta, $GH_FALSO). Nada vai para o GitHub.
import json, os, subprocess, sys, time
args = sys.argv[1:]
base = os.environ.get('GH_FALSO') or '/tmp/gh-falso'
os.makedirs(base, exist_ok=True)
marca = os.path.join(base, 'logado')
open(os.environ.get('FALSO_LOG', '/dev/null'), 'a').write(json.dumps(['gh'] + args) + '\n')
if args[:2] == ['auth', 'status']:
    hosts = {'github.com': [{'active': True, 'state': 'success', 'login': open(marca).read().strip()}]} if os.path.exists(marca) else {}
    print(json.dumps({'hosts': hosts})); sys.exit(0)
if args[:2] == ['auth', 'login']:
    print('! First copy your one-time code: ABCD-1234', file=sys.stderr, flush=True)
    print('Open this URL to continue in your web browser: https://github.com/login/device', file=sys.stderr, flush=True)
    time.sleep(float(os.environ.get('FALSO_ESPERA', '1.5')))
    open(marca, 'w').write(os.environ.get('GH_FALSO_LOGIN', 'ana-souza'))
    print('✓ Logged in as ana-souza', file=sys.stderr); sys.exit(0)
if args[:2] == ['auth', 'setup-git']:
    sys.exit(0)
if args[:2] == ['repo', 'create']:
    nome, pasta = args[2], args[args.index('--source') + 1]
    nu = os.path.join(base, nome + '.git')
    subprocess.run(['git', 'init', '-q', '--bare', nu], check=True)
    subprocess.run(['git', '-C', pasta, 'remote', 'add', 'origin', 'file://' + nu], check=True)
    subprocess.run(['git', '-C', pasta, 'push', '-q', '-u', 'origin', 'HEAD'], check=True)
    print('https://github.com/ana-souza/' + nome); sys.exit(0)
if args[:2] == ['repo', 'list']:
    print(json.dumps([{'name': n[:-4], 'nameWithOwner': 'ana-souza/' + n[:-4], 'description': '', 'updatedAt': '2026-11-27T10:00:00Z',
                       'isPrivate': True, 'url': 'file://' + os.path.join(base, n)} for n in sorted(os.listdir(base)) if n.endswith('.git')]))
    sys.exit(0)
print('gh falso: comando não imitado: %s' % args, file=sys.stderr); sys.exit(1)
