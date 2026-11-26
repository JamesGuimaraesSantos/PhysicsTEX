r"""Comandos personalizados (barra de comandos): os padrões para físicos e a mescla com os do usuário.

Cada comando é {id, rotulo, nome, modelo}. `rotulo` é o que aparece no botão (texto curto, pode ter
símbolos Unicode), `nome` é a descrição e `modelo` é o LaTeX inserido, no formato de snippet do
CodeMirror: ${} marca os lugares por onde o Tab passa e ${nome} um lugar com texto sugerido. Não usar ${0}:
misturado com campos sem número, o CodeMirror o trata como o primeiro campo. Chaves dentro de um ${…} vão escapadas (\{ \}); para chaves literais use \lbrace e \rbrace. Se houver texto selecionado, ele entra no primeiro lugar.
Os padrões têm id "p:…"; os criados pelo usuário, "u:…".
"""

PADRAO = [
    # notação de Dirac
    ('p:ket', '|ψ⟩', 'Ket |ψ⟩', r'\ket{${\psi}}'),
    ('p:bra', '⟨ψ|', 'Bra ⟨ψ|', r'\bra{${\psi}}'),
    ('p:braket', '⟨φ|ψ⟩', 'Produto interno ⟨φ|ψ⟩', r'\braket{${\phi}}{${\psi}}'),
    ('p:ket-puro', '|ψ⟩ₜₑₓ', 'Ket sem pacote: |ψ⟩ com \\rangle', r'\left| ${\psi} \right\rangle'),
    ('p:valor-esperado', '⟨Ô⟩', 'Valor esperado ⟨Ô⟩', r'\left\langle ${\hat\{O\}} \right\rangle'),
    ('p:elemento', '⟨m|Ĥ|n⟩', 'Elemento de matriz ⟨m|Ĥ|n⟩', r'\left\langle ${m} \middle| ${\hat\{H\}} \middle| ${n} \right\rangle'),
    ('p:projetor', '|ψ⟩⟨ψ|', 'Projetor |ψ⟩⟨ψ|', r'\left| ${\psi} \right\rangle \left\langle ${\psi} \right|'),
    ('p:comutador', '[A,B]', 'Comutador [A, B]', r'\left[ ${\hat\{A\}}, ${\hat\{B\}} \right]'),
    ('p:anticomutador', '{A,B}', 'Anticomutador {A, B}', r'\left\lbrace ${\hat\{A\}}, ${\hat\{B\}} \right\rbrace'),
    # cálculo
    ('p:parcial', '∂f/∂x', 'Derivada parcial', r'\frac{\partial ${f}}{\partial ${x}}'),
    ('p:derivada', 'df/dx', 'Derivada total', r'\frac{\mathrm{d} ${f}}{\mathrm{d} ${x}}'),
    ('p:funcional', 'δS/δφ', 'Derivada funcional', r'\frac{\delta ${S}}{\delta ${\phi}}'),
    ('p:integral', '∫ₐᵇ', 'Integral definida', r'\int_{${a}}^{${b}} ${f}\, \mathrm{d}${x}'),
    ('p:integral-d4x', '∫d⁴x', 'Integral no espaço-tempo', r'\int \mathrm{d}^4 x\, ${\mathcal\{L\}}'),
    ('p:caminho', '∫𝒟φ', 'Integral de caminho', r'\int \mathcal{D}${\phi}\, e^{i S[${\phi}]/\hbar}'),
    ('p:soma', 'Σ', 'Somatório', r'\sum_{${n=0}}^{${\infty}} '),
    ('p:exp', 'eⁱᵖˣ', 'Exponencial', r'e^{${i k x}}'),
    # tensores e relatividade
    ('p:tensor-cima', 'Tᵘᵛ', 'Índices em cima', r'${T}^{${\mu\nu}}'),
    ('p:tensor-baixo', 'Tᵤᵥ', 'Índices embaixo', r'${T}_{${\mu\nu}}'),
    ('p:metrica', 'g_μν', 'Métrica', r'g_{${\mu\nu}}'),
    ('p:christoffel', 'Γᵏᵢⱼ', 'Símbolo de Christoffel', r'\Gamma^{${\lambda}}_{${\mu\nu}}'),
    ('p:covariante', '∇μ', 'Derivada covariante', r'\nabla_{${\mu}}'),
    ('p:lagrangiana', 'ℒ', 'Densidade lagrangiana', r'\mathcal{L}'),
    ('p:hamiltoniano', 'Ĥ', 'Hamiltoniano', r'\hat{H}'),
    ('p:hbar', 'ℏ', 'h cortado', r'\hbar'),
    # ambientes
    ('p:equacao-label', 'eq + label', 'Equação numerada com \\label', '\\begin{equation}\\label{eq:${rotulo}}\n\t${}\n\\end{equation}'),
    ('p:equacao-estrela', 'eq*', 'Equação sem número', '\\begin{equation*}\n\t${}\n\\end{equation*}'),
    ('p:align-label', 'align + label', 'Várias linhas alinhadas, numeradas', '\\begin{align}\\label{eq:${rotulo}}\n\t${} &= ${} \\\\\n\t&= ${}\n\\end{align}'),
    ('p:align-estrela', 'align*', 'Várias linhas alinhadas, sem número', '\\begin{align*}\n\t${} &= ${} \\\\\n\t&= ${}\n\\end{align*}'),
    ('p:figura', 'Figura', 'Figura com legenda e rótulo',
     '\\begin{figure}[htbp]\n\t\\centering\n\t\\includegraphics[width=0.7\\linewidth]{${arquivo}}\n\t\\caption{${legenda}}\n\t\\label{fig:${rotulo}}\n\\end{figure}'),
    ('p:tabela', 'Tabela', 'Tabela com legenda e rótulo',
     '\\begin{table}[htbp]\n\t\\centering\n\t\\caption{${legenda}}\n\t\\label{tab:${rotulo}}\n\t\\begin{tabular}{${ccc}}\n\t\t\\hline\n\t\t${A} & ${B} & ${C} \\\\\n\t\t\\hline\n\t\t${} &  &  \\\\\n\t\t\\hline\n\t\\end{tabular}\n\\end{table}'),
    ('p:matriz', '(a b; c d)', 'Matriz 2×2', '\\begin{pmatrix}\n\t${a} & ${b} \\\\\n\t${c} & ${d}\n\\end{pmatrix}'),
    ('p:casos', 'casos', 'Função por partes', '\\begin{cases}\n\t${} & \\text{se } ${} \\\\\n\t${} & \\text{caso contrário}\n\\end{cases}'),
    ('p:itemize', '• lista', 'Lista com marcadores', '\\begin{itemize}\n\t\\item ${}\n\\end{itemize}'),
    ('p:secao', '§ seção', 'Seção com \\label', '\\section{${título}}\\label{sec:${rotulo}}\n'),
]


def padroes():
    return [{'id': i, 'rotulo': r, 'nome': n, 'modelo': m} for i, r, n, m in PADRAO]


def mesclar(salvos, removidos):
    """Lista final: os salvos (na ordem do usuário) + padrões novos que ainda não estão lá."""
    if salvos is None:
        return padroes()
    ids = {c.get('id') for c in salvos}
    lista = [dict(c) for c in salvos if c.get('id') and c.get('modelo') is not None]
    for c in padroes():
        if c['id'] not in ids and c['id'] not in (removidos or []):
            lista.append(c)
    return lista


def restaurar(salvos):
    """Volta os padrões ao original (inclusive os removidos), mantendo os comandos do usuário."""
    usuario = [dict(c) for c in (salvos or []) if not str(c.get('id', '')).startswith('p:')]
    return padroes() + usuario
