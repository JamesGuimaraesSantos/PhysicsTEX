#!/usr/bin/env python3
# "codex" de mentira para os testes: imita a saída --json do `codex exec` (formato observado no codex-cli 0.171) e
# edita main.tex de verdade (por um "comando", como o Codex faz), sem chamar a OpenAI.
import sys, json, os, time
args = sys.argv[1:]
open(os.environ.get('FALSO_LOG', '/dev/null'), 'a').write(json.dumps(['codex'] + args) + '\n')
if args[:2] == ['login', 'status']:
    print('Logged in using ChatGPT' if os.environ.get('FALSO_LOGADO', '1') == '1' else 'Not logged in'); sys.exit(0)
pedido = sys.stdin.read()
open(os.environ.get('FALSO_LOG', '/dev/null'), 'a').write('PEDIDO ' + json.dumps(pedido) + '\n')
if 'resume' in args and 'perdida' in args:
    print('Error: thread/resume: thread/resume failed: no rollout found for thread id perdida (code -32600)', file=sys.stderr); sys.exit(1)
def out(e): print(json.dumps(e, ensure_ascii=False), flush=True); time.sleep(0.1)
out({'type': 'thread.started', 'thread_id': '01a21eb0-781b-7660-857c-46fd47e252e2'})
out({'type': 'turn.started'})
out({'type': 'item.completed', 'item': {'id': 'item_0', 'type': 'agent_message', 'text': 'Vou corrigir `main.tex`.'}})
c1 = {'id': 'item_1', 'type': 'command_execution', 'command': "/bin/bash -lc \"rg -n 'xão' main.tex\"", 'aggregated_output': '', 'exit_code': None, 'status': 'in_progress'}
out({'type': 'item.started', 'item': c1})
out({'type': 'item.completed', 'item': dict(c1, aggregated_output='1:As soluções xão boas.\n', exit_code=0, status='completed')})
c2 = {'id': 'item_2', 'type': 'command_execution', 'command': '/bin/bash -lc "python3 -c \'...\'"', 'aggregated_output': '', 'exit_code': None, 'status': 'in_progress'}
out({'type': 'item.started', 'item': c2})
alvo = os.path.join(os.getcwd(), 'main.tex')
texto = open(alvo, encoding='utf-8').read()
open(alvo, 'w', encoding='utf-8').write(texto.replace('xão', 'são'))
out({'type': 'item.completed', 'item': dict(c2, exit_code=0, status='completed')})
out({'type': 'item.completed', 'item': {'id': 'item_3', 'type': 'agent_message', 'text': 'Troquei “xão” por “são” em [main.tex](<%s>).' % alvo}})
out({'type': 'turn.completed', 'usage': {'input_tokens': 10, 'output_tokens': 5}})
