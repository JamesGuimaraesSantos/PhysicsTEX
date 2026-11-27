#!/usr/bin/env python3
# "agy" de mentira para os testes: imita a saída stream-json do Antigravity CLI (formato observado no agy 1.5.17) e
# edita main.tex de verdade, sem chamar o Google. Use com o PATH apontando para uma pasta onde ele se chame "agy".
import sys, json, os, time
args = sys.argv[1:]
open(os.environ.get('FALSO_LOG', '/dev/null'), 'a').write(json.dumps(['agy'] + args) + '\n')
if args[:1] == ['models']:
    if os.environ.get('FALSO_LOGADO', '1') != '1':
        print('Fetching available models...\nError: Please sign in to view available models. Launch the CLI without arguments to sign in.'); sys.exit(1)
    print('Fetching available models...\ngemini-3.8-flash-low\tGemini 3.8 Flash (Low)\ngemini-4-neon-high\tGemini 4 Neon (High)'); sys.exit(0)
pedido = next((a[len('--print='):] for a in args if a.startswith('--print=')), '')
open(os.environ.get('FALSO_LOG', '/dev/null'), 'a').write('PEDIDO ' + json.dumps(pedido) + '\n')
cid = '379e7b2c-b851-48c0-baaf-6bf365baa578'
if '--conversation' in args and args[args.index('--conversation') + 1] == 'perdida':
    print('warning: conversation "perdida" not found', file=sys.stderr)
def out(e): print(json.dumps(e), flush=True); time.sleep(0.1)
def passo(i, estado, tipo, **x): out({'event': 'step_update', 'step_update': dict({'conversation_id': cid, 'step_index': i, 'state': estado, 'step_type': tipo}, **x)})
out({'event': 'init', 'conversation_id': cid, 'init': {'model': 'gemini-3.8-flash-low', 'cwd': os.getcwd(), 'permission_mode': 'request-review'}})
passo(0, 'DONE', 'user_input')
alvo = os.path.join(os.getcwd(), 'main.tex')
cmd = {'name': 'run_command', 'parameters': {'CommandLine': "sed -i 's/xão/são/' main.tex"}}
passo(1, 'ACTIVE', 'tool', tool_name='run_command', tool_info=cmd)
passo(1, 'ERROR', 'tool', tool_name='run_command', tool_info=dict(cmd, error={'type': 'TOOL_ERROR', 'message': 'Permission denied for unsandboxed(sed). Matches user-configured deny rule.'}))
ler = {'name': 'read_file', 'parameters': {'Path': alvo}}
passo(2, 'ACTIVE', 'tool', tool_name='read_file', tool_info=ler)
passo(2, 'DONE', 'tool', tool_name='read_file', tool_info=dict(ler, output='2 lines'))
ed = {'name': 'edit_file', 'parameters': {'Path': alvo}}
passo(3, 'ACTIVE', 'tool', tool_name='edit_file', tool_info=ed)
texto = open(alvo, encoding='utf-8').read()
open(alvo, 'w', encoding='utf-8').write(texto.replace('variaveis', 'variáveis'))
passo(3, 'DONE', 'tool', tool_name='edit_file', tool_info=ed)
for t in ['Corrigi ', '"variaveis" em ', '[main.tex](file://%s).' % alvo]:
    passo(4, 'ACTIVE', 'agent_response', text_delta=t)
passo(4, 'DONE', 'agent_response', text_delta='\n')
final = 'Corrigi "variaveis" em [main.tex](file://%s).\n' % alvo
out({'event': 'result', 'result': {'conversation_id': cid, 'status': 'SUCCESS', 'response': final, 'num_turns': 1}})
