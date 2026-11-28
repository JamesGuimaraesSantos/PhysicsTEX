#!/usr/bin/env python3
# "rclone" de mentira para os testes da nuvem: tudo vai para o rclone de verdade ($RCLONE_REAL), menos o
# "rclone authorize", que imita o login pelo navegador (mostra o endereço local, espera e devolve um token falso).
# Use com RCLONE_CONFIG apontando para um arquivo temporário: a configuração do usuário nunca é tocada.
import json, os, sys, time
args = sys.argv[1:]
open(os.environ.get('FALSO_LOG', '/dev/null'), 'a').write(json.dumps(['rclone'] + args) + '\n')
if args[:1] == ['authorize']:
    print('NOTICE: Please go to the following link: http://127.0.0.1:53682/auth?state=teste-falso', file=sys.stderr, flush=True)
    print('NOTICE: Waiting for code...', file=sys.stderr, flush=True)
    time.sleep(float(os.environ.get('FALSO_ESPERA', '1.5')))
    if os.environ.get('FALSO_RECUSAR'):
        print('ERROR: Failed to get token: access_denied', file=sys.stderr); sys.exit(1)
    token = {'access_token': 'falso', 'token_type': 'bearer', 'refresh_token': 'falso', 'expiry': '2030-01-01T00:00:00Z'}
    print('Paste the following into your remote machine --->\n%s\n<---End paste' % json.dumps(token)); sys.exit(0)
# FALSO_ONEDRIVE: imita a parte do OneDrive que usa a internet (a lista de unidades e a conferência de cada uma).
# FALSO_UNIDADES = "id|Nome (tipo),…" na ordem da lista; FALSO_UNIDADES_OK = os ids que abrem.
# FALSO_PRONTO = um arquivo: enquanto ele não existe, a conta "nunca abriu o OneDrive" (nenhuma unidade abre); quando
# existe (o teste o cria ao "abrir o OneDrive no navegador"), a lista passa a ser FALSO_UNIDADES_DEPOIS, e todas abrem.
if os.environ.get('FALSO_PRONTO') and os.path.exists(os.environ['FALSO_PRONTO']):
    os.environ['FALSO_UNIDADES'] = os.environ['FALSO_UNIDADES_DEPOIS']
    os.environ['FALSO_UNIDADES_OK'] = ','.join(u.split('|')[0] for u in os.environ['FALSO_UNIDADES_DEPOIS'].split(','))
if os.environ.get('FALSO_ONEDRIVE') and args[:2] == ['config', 'update'] and '--state' in args:
    estado, resultado = args[args.index('--state') + 1], args[args.index('--result') + 1]
    if estado == 'choose_type_done' and resultado == 'onedrive':
        ex = [{'Value': u.split('|')[0], 'Help': u.split('|')[1]} for u in os.environ['FALSO_UNIDADES'].split(',')]
        print(json.dumps({'State': 'driveid_final', 'Option': {'Name': 'config_driveid', 'Default': ex[0]['Value'], 'DefaultStr': ex[0]['Value'],
                                                               'Examples': ex}, 'Error': '', 'Result': ''})); sys.exit(0)
    if estado == 'driveid_final':
        if resultado in os.environ.get('FALSO_UNIDADES_OK', '').split(','):
            print(json.dumps({'State': 'driveid_final_end', 'Option': {'Name': 'config_drive_ok', 'DefaultStr': 'true', 'Examples': []}, 'Error': '', 'Result': ''}))
        else:
            print(json.dumps({'State': '', 'Option': None, 'Result': '', 'Error': 'Failed to query root for drive "%s": HTTP error 400 (400 Bad Request) '
                              'returned body: "{\\"error\\":{\\"code\\":\\"invalidRequest\\",\\"message\\":\\"ObjectHandle is Invalid\\"}}"' % resultado}))
        sys.exit(0)
    if estado == 'driveid_final_end':
        print(json.dumps({'State': '', 'Option': None, 'Error': '', 'Result': ''})); sys.exit(0)
# com RCLONE_FALSO_PASTA, os serviços criados pelo PhysicsTEX (physicstex-dropbox:…) viram pastas locais: o envio
# e a prévia funcionam sem internet (a configuração continua a do rclone de verdade)
base = os.environ.get('RCLONE_FALSO_PASTA')
if base and args[:1] != ['config']:
    import re
    args = [re.sub(r'^(physicstex-\w+):(.*)$', lambda m: os.path.join(base, m.group(1), m.group(2)), a) for a in args]
os.execv(os.environ['RCLONE_REAL'], [os.environ['RCLONE_REAL']] + args)
