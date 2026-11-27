#!/usr/bin/env python3
# "claude" de mentira para os testes do painel do Claude: imita a saída stream-json do Claude Code (o formato
# observado no Claude Code 2.1) e edita main.tex de verdade, sem chamar a Anthropic. Use com o PATH apontando para
# uma pasta onde ele se chame "claude" (veja TesteAssistente).
import sys, json, os, time, re
args = sys.argv[1:]
open(os.environ.get('FALSO_LOG', '/dev/null'), 'a').write(json.dumps(args) + '\n')
if args[:2] == ['auth', 'status']:
    print(json.dumps({'loggedIn': os.environ.get('FALSO_LOGADO', '1') == '1', 'email': 'ana@exemplo.org', 'authMethod': 'claude.ai'})); sys.exit(0)
pedido = sys.stdin.read()
open(os.environ.get('FALSO_LOG', '/dev/null'), 'a').write('PEDIDO ' + json.dumps(pedido) + '\n')
def out(e): print(json.dumps(e), flush=True); time.sleep(0.15)
sid = '11111111-2222-4333-8444-555555555555'
if '--resume' in args and args[args.index('--resume') + 1] == 'perdida':
    print('No conversation found with session ID: perdida', file=sys.stderr); sys.exit(1)
out({'type': 'system', 'subtype': 'init', 'session_id': sid, 'model': 'falso', 'tools': ['Read', 'Edit']})
cwd = os.getcwd(); alvo = os.path.join(cwd, 'main.tex')
out({'type': 'assistant', 'message': {'content': [{'type': 'tool_use', 'id': 't1', 'name': 'Read', 'input': {'file_path': alvo}}]}})
out({'type': 'user', 'message': {'content': [{'type': 'tool_result', 'tool_use_id': 't1', 'content': '...'}]}})
texto = open(alvo, encoding='utf-8').read()
novo = texto.replace('xão', 'são').replace('variaveis', 'variáveis')
out({'type': 'assistant', 'message': {'content': [{'type': 'tool_use', 'id': 't2', 'name': 'Edit', 'input': {'file_path': alvo, 'old_string': 'xão', 'new_string': 'cujas soluções são'}}]}})
open(alvo, 'w', encoding='utf-8').write(novo)
out({'type': 'user', 'message': {'content': [{'type': 'tool_result', 'tool_use_id': 't2', 'content': 'ok'}]}})
for pedaco in ['Corrigi ', '**dois** erros em `main.tex`:\n\n', '- "xão" → "são";\n', '- "variaveis" → "variáveis".']:
    out({'type': 'stream_event', 'event': {'type': 'content_block_delta', 'delta': {'type': 'text_delta', 'text': pedaco}}})
final = 'Corrigi **dois** erros em `main.tex`:\n\n- "xão" → "são";\n- "variaveis" → "variáveis".'
out({'type': 'assistant', 'message': {'content': [{'type': 'text', 'text': final}]}})
out({'type': 'result', 'subtype': 'success', 'is_error': False, 'result': final, 'session_id': sid, 'permission_denials': [{'tool_name': 'Bash'}]})
