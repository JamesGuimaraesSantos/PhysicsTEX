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

# modo leitura (3.4): só lê. Dúvidas das marcas: abre cada recorte e responde uma seção "### Mn" por marca
if '[Dúvidas de leitura' in pedido or os.path.isfile(os.path.join(cwd, 'documento.pdf')):
    rotulos = re.findall(r'^(M\d+) · ', pedido, re.M)
    for k, r in enumerate(rotulos):
        out({'type': 'assistant', 'message': {'content': [{'type': 'tool_use', 'id': 'r%d' % k, 'name': 'Read', 'input': {'file_path': os.path.join(cwd, 'marcas', r + '.png')}}]}})
        out({'type': 'user', 'message': {'content': [{'type': 'tool_result', 'tool_use_id': 'r%d' % k, 'content': '[imagem]'}]}})
    if rotulos:
        secoes = []
        textos = [
            'A equação de Schrödinger diz como o estado evolui no tempo:\n$$i\\hbar\\,\\frac{\\partial\\psi}{\\partial t} = \\hat H\\psi$$\n'
            'O operador $\\hat H$ é o **hamiltoniano**, a energia total: cinética, $-\\frac{\\hbar^2}{2m}\\partial_x^2$, mais potencial, $V(x)$. '
            'É o papel que $F = ma$ tem na mecânica clássica.',
            'Porque $V$ não depende de $t$: o lado direito só mexe em $x$ e o esquerdo só em $t$.\n\n'
            '- Com $\\psi(x,t) = \\phi(x)\\,T(t)$, cada lado vira uma função de uma variável só;\n'
            '- os dois só podem ser iguais a uma constante, a energia $E$;\n- daí $T(t) = e^{-iEt/\\hbar}$ e sobra $\\hat H\\phi = E\\phi$.',
        ]
        for k, r in enumerate(rotulos):
            secoes.append('### %s\n%s%s' % (r, textos[k % 2], ('\n\nIsso usa o resultado da %s.' % rotulos[0]) if k else ''))
        final = 'Vamos por partes.\n\n' + '\n\n'.join(secoes)
    else:
        final = 'Na página que você está lendo, o autor usa a notação de Dirac: $|\\psi\\rangle$ é um vetor de estado.'
    for pedaco in [final[:40], final[40:]]:
        out({'type': 'stream_event', 'event': {'type': 'content_block_delta', 'delta': {'type': 'text_delta', 'text': pedaco}}})
    out({'type': 'assistant', 'message': {'content': [{'type': 'text', 'text': final}]}})
    out({'type': 'result', 'subtype': 'success', 'is_error': False, 'result': final, 'session_id': sid, 'permission_denials': []})
    sys.exit(0)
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
