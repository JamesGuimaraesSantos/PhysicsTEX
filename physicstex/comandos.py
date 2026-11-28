r"""Comandos personalizados, separados por tipo de física, mais os comuns (ambientes etc.).

Estrutura guardada na configuração (`cfg['comandos']`):
    {'tipos': [{'id', 'nome', 'comandos': [cmd, ...]}, ...], 'comuns': [cmd, ...], 'removidos': [ids]}
Cada comando é {id, rotulo, nome, modelo}: `rotulo` aparece no botão, `nome` é a descrição e `modelo` é o
LaTeX inserido, no formato de snippet do CodeMirror: ${} marca os lugares por onde o Tab passa e ${texto}
um lugar com texto sugerido (o Tab segue a ordem em que aparecem). Não usar ${0}: misturado com campos sem
número, o CodeMirror o trata como o primeiro campo. Chaves dentro de um ${…} vão escapadas (\{ \});
para chaves literais use \lbrace e \rbrace. Texto selecionado entra no primeiro lugar.
Os padrões têm id "p:…" (comandos) e "t:…" (tipos); os criados pelo usuário, "u:…".
"""
import os
import re
from pathlib import Path

# --------------------------------------------------------------------------- tipos padrão
NEWTONIANA = [
    ('vetor', 'v⃗', 'Vetor com seta', r'\vec{${v}}'),
    ('versor', 'x̂', 'Versor (vetor unitário)', r'\hat{${x}}'),
    ('negrito', '𝐯', 'Vetor em negrito', r'\mathbf{${v}}'),
    ('ponto', 'ẋ', 'Derivada no tempo', r'\dot{${x}}'),
    ('ponto2', 'ẍ', 'Segunda derivada no tempo', r'\ddot{${x}}'),
    ('derivada', 'dx/dt', 'Derivada total', r'\frac{\mathrm{d} ${x}}{\mathrm{d} ${t}}'),
    ('newton', 'F⃗ = m a⃗', 'Segunda lei de Newton', r'\vec{F} = m \ddot{\vec{r}}'),
    ('momento', 'p⃗ = m v⃗', 'Momento linear', r'\vec{p} = m \vec{v}'),
    ('angular', 'L⃗ = r⃗ × p⃗', 'Momento angular', r'\vec{L} = \vec{r} \times \vec{p}'),
    ('torque', 'τ⃗ = r⃗ × F⃗', 'Torque', r'\vec{\tau} = \vec{r} \times \vec{F}'),
    ('vetorial', 'a⃗ × b⃗', 'Produto vetorial', r'${\vec\{a\}} \times ${\vec\{b\}}'),
    ('escalar', 'a⃗ · b⃗', 'Produto escalar', r'${\vec\{a\}} \cdot ${\vec\{b\}}'),
    ('cinetica', 'T = ½mv²', 'Energia cinética', r'T = \frac{1}{2} m ${v}^2'),
    ('conservativa', 'F⃗ = −∇V', 'Força conservativa', r'\vec{F} = -\nabla ${V}'),
    ('trabalho', 'W = ∫F⃗·dr⃗', 'Trabalho (integral de linha)', r'W = \int_{${C}} \vec{F} \cdot \mathrm{d}\vec{r}'),
    ('lagrangiana', 'L = T − V', 'Lagrangiana', r'L = T - V'),
    ('acao', 'S = ∫L dt', 'Ação', r'S = \int_{${t_1}}^{${t_2}} L(q, \dot{q}, t)\, \mathrm{d}t'),
    ('euler-lagrange', 'Euler–Lagrange', 'Equação de Euler–Lagrange',
     r'\frac{\mathrm{d}}{\mathrm{d}t} \frac{\partial L}{\partial \dot{q}_{${i}}} - \frac{\partial L}{\partial q_{${i}}} = 0'),
    ('conjugado', 'pᵢ = ∂L/∂q̇ᵢ', 'Momento conjugado', r'p_{${i}} = \frac{\partial L}{\partial \dot{q}_{${i}}}'),
    ('hamiltoniana', 'H = Σpq̇ − L', 'Hamiltoniana', r'H = \sum_{i} p_i \dot{q}_i - L'),
    ('hamilton', 'q̇ = ∂H/∂p', 'Equações de Hamilton',
     r'\dot{q}_{${i}} = \frac{\partial H}{\partial p_{${i}}}, \qquad \dot{p}_{${i}} = -\frac{\partial H}{\partial q_{${i}}}'),
    ('poisson', '{f, g}', 'Parêntese de Poisson', r'\left\lbrace ${f}, ${g} \right\rbrace'),
    ('oscilador', 'ẍ + ω²x = 0', 'Oscilador harmônico', r'\ddot{${x}} + \omega^2 ${x} = 0'),
]

RELATIVIDADE = [
    ('metrica', 'g_μν', 'Métrica', r'g_{${\mu\nu}}'),
    ('metrica-inv', 'g^μν', 'Métrica inversa', r'g^{${\mu\nu}}'),
    ('minkowski', 'η_μν', 'Métrica de Minkowski', r'\eta_{${\mu\nu}}'),
    ('linha', 'ds²', 'Elemento de linha', r'\mathrm{d}s^2 = g_{\mu\nu}\, \mathrm{d}x^\mu \mathrm{d}x^\nu'),
    ('parcial', '∂_μ', 'Derivada parcial', r'\partial_{${\mu}}'),
    ('covariante', '∇_μ', 'Derivada covariante', r'\nabla_{${\mu}}'),
    ('christoffel', 'Γᵏᵢⱼ', 'Símbolo de Christoffel', r'\Gamma^{${\lambda}}_{${\mu\nu}}'),
    ('christoffel-def', 'Γ = ½g(∂g)', 'Christoffel pela métrica',
     r'\Gamma^{\lambda}_{\mu\nu} = \frac{1}{2} g^{\lambda\sigma} \left( \partial_\mu g_{\nu\sigma} + \partial_\nu g_{\mu\sigma} - \partial_\sigma g_{\mu\nu} \right)'),
    ('riemann', 'R^ρ_σμν', 'Tensor de Riemann', r'R^{${\rho}}{}_{${\sigma\mu\nu}}'),
    ('ricci', 'R_μν', 'Tensor de Ricci', r'R_{${\mu\nu}}'),
    ('escalar', 'R', 'Escalar de Ricci', r'R = g^{\mu\nu} R_{\mu\nu}'),
    ('einstein-tensor', 'G_μν', 'Tensor de Einstein', r'G_{\mu\nu} = R_{\mu\nu} - \frac{1}{2} R\, g_{\mu\nu}'),
    ('einstein', 'G + Λg = 8πGT', 'Equação de Einstein', r'G_{\mu\nu} + \Lambda g_{\mu\nu} = 8\pi G\, T_{\mu\nu}'),
    ('energia-momento', 'T^μν', 'Tensor energia-momento', r'T^{${\mu\nu}}'),
    ('einstein-hilbert', 'S_EH', 'Ação de Einstein–Hilbert', r'S = \frac{1}{16\pi G} \int \mathrm{d}^4x \sqrt{-g}\, ${R}'),
    ('raiz-g', '√−g', 'Raiz do determinante', r'\sqrt{-g}'),
    ('geodesica', 'geodésica', 'Equação da geodésica',
     r'\frac{\mathrm{d}^2 x^\mu}{\mathrm{d}\tau^2} + \Gamma^{\mu}_{\alpha\beta} \frac{\mathrm{d}x^\alpha}{\mathrm{d}\tau} \frac{\mathrm{d}x^\beta}{\mathrm{d}\tau} = 0'),
    ('quadrivelocidade', 'u^μ', 'Quadrivelocidade', r'u^\mu = \frac{\mathrm{d}x^\mu}{\mathrm{d}\tau}'),
    ('schwarzschild', 'Schwarzschild', 'Métrica de Schwarzschild',
     r'\mathrm{d}s^2 = -\left(1 - \frac{2GM}{r}\right) \mathrm{d}t^2 + \left(1 - \frac{2GM}{r}\right)^{-1} \mathrm{d}r^2 + r^2 \mathrm{d}\Omega^2'),
    ('flrw', 'FLRW', 'Métrica FLRW',
     r'\mathrm{d}s^2 = -\mathrm{d}t^2 + a(t)^2 \left( \frac{\mathrm{d}r^2}{1 - k r^2} + r^2 \mathrm{d}\Omega^2 \right)'),
    ('kronecker', 'δ^μ_ν', 'Delta de Kronecker', r'\delta^{${\mu}}_{${\nu}}'),
    ('levi-civita', 'ε_μνρσ', 'Levi-Civita', r'\epsilon_{${\mu\nu\rho\sigma}}'),
    ('simetrico', 'T_(μν)', 'Parte simétrica', r'${T}_{(${\mu\nu})}'),
    ('antissimetrico', 'T_[μν]', 'Parte antissimétrica', r'${T}_{[${\mu\nu}]}'),
    ('killing', 'Killing', 'Equação de Killing', r'\nabla_{(\mu} \xi_{\nu)} = 0'),
    ('lie', '£_ξ', 'Derivada de Lie', r'\mathcal{L}_{${\xi}}'),
]

QUANTICA = [
    ('ket', '|ψ⟩', 'Ket (pacote physics ou braket)', r'\ket{${\psi}}'),
    ('bra', '⟨ψ|', 'Bra', r'\bra{${\psi}}'),
    ('braket', '⟨φ|ψ⟩', 'Produto interno', r'\braket{${\phi}}{${\psi}}'),
    ('valor-esperado', '⟨Ô⟩', 'Valor esperado', r'\left\langle ${\hat\{O\}} \right\rangle'),
    ('elemento', '⟨m|Ĥ|n⟩', 'Elemento de matriz', r'\left\langle ${m} \middle| ${\hat\{H\}} \middle| ${n} \right\rangle'),
    ('projetor', '|ψ⟩⟨ψ|', 'Projetor', r'\left| ${\psi} \right\rangle \left\langle ${\psi} \right|'),
    ('comutador', '[A, B]', 'Comutador', r'\left[ ${\hat\{A\}}, ${\hat\{B\}} \right]'),
    ('anticomutador', '{A, B}', 'Anticomutador', r'\left\lbrace ${\hat\{A\}}, ${\hat\{B\}} \right\rbrace'),
    ('hamiltoniano', 'Ĥ', 'Hamiltoniano', r'\hat{H}'),
    ('hbar', 'ℏ', 'h cortado', r'\hbar'),
    ('schrodinger', 'iℏ∂ₜψ = Ĥψ', 'Equação de Schrödinger',
     r'i\hbar \frac{\partial}{\partial t} \left| ${\psi(t)} \right\rangle = \hat{H} \left| ${\psi(t)} \right\rangle'),
    ('schrodinger-estacionaria', 'Ĥψ = Eψ', 'Schrödinger independente do tempo',
     r'-\frac{\hbar^2}{2m} \nabla^2 \psi(\vec{r}) + V(\vec{r})\, \psi(\vec{r}) = E\, \psi(\vec{r})'),
    ('momento', 'p̂ = −iℏ∇', 'Operador momento', r'\hat{p} = -i\hbar \nabla'),
    ('canonica', '[x̂, p̂] = iℏ', 'Relação canônica', r'\left[ \hat{x}, \hat{p} \right] = i\hbar'),
    ('aniquilacao', 'â', 'Operador de aniquilação', r'\hat{a}'),
    ('criacao', 'â†', 'Operador de criação', r'\hat{a}^\dagger'),
    ('completeza', 'Σ|n⟩⟨n| = 1', 'Relação de completeza', r'\sum_{${n}} \left| ${n} \right\rangle \left\langle ${n} \right| = \mathbb{I}'),
    ('evolucao', 'e^{−iĤt/ℏ}', 'Operador de evolução', r'e^{-i \hat{H} ${t} / \hbar}'),
    ('funcao-onda', 'ψ(x,t)', 'Função de onda', r'\psi(${x}, ${t})'),
    ('densidade', '|ψ|²', 'Densidade de probabilidade', r'\left| \psi(${x}) \right|^2'),
    ('normalizacao', '∫|ψ|² = 1', 'Normalização', r'\int_{-\infty}^{\infty} \left| \psi(x) \right|^2 \mathrm{d}x = 1'),
    ('pauli', 'σ_x σ_y σ_z', 'Matrizes de Pauli',
     '\\sigma_x = \\begin{pmatrix} 0 & 1 \\\\ 1 & 0 \\end{pmatrix}, \\quad\n\\sigma_y = \\begin{pmatrix} 0 & -i \\\\ i & 0 \\end{pmatrix}, \\quad\n\\sigma_z = \\begin{pmatrix} 1 & 0 \\\\ 0 & -1 \\end{pmatrix}'),
    ('tensorial', 'A ⊗ B', 'Produto tensorial', r'${A} \otimes ${B}'),
    ('densidade-op', 'ρ = Σ p|ψ⟩⟨ψ|', 'Matriz densidade',
     r'\hat{\rho} = \sum_{i} p_i \left| \psi_i \right\rangle \left\langle \psi_i \right|'),
    ('traco', 'Tr ρ', 'Traço', r'\operatorname{Tr}\left( ${\hat\{\rho\}} \right)'),
]

ESTATISTICA = [
    ('particao', 'Z = Σe^{−βE}', 'Função de partição', r'Z = \sum_{${i}} e^{-\beta E_{${i}}}'),
    ('beta', 'β = 1/k_BT', 'Temperatura inversa', r'\beta = \frac{1}{k_B T}'),
    ('kb', 'k_B', 'Constante de Boltzmann', r'k_B'),
    ('boltzmann', 'pᵢ = e^{−βEᵢ}/Z', 'Distribuição de Boltzmann', r'p_i = \frac{e^{-\beta E_i}}{Z}'),
    ('media', '⟨A⟩', 'Média térmica', r'\langle ${A} \rangle = \frac{1}{Z} \sum_{i} ${A}_i\, e^{-\beta E_i}'),
    ('energia-livre', 'F = −k_BT ln Z', 'Energia livre de Helmholtz', r'F = -k_B T \ln Z'),
    ('energia-media', 'U = −∂ ln Z/∂β', 'Energia média', r'U = -\frac{\partial \ln Z}{\partial \beta}'),
    ('entropia', 'S = −k_B Σ p ln p', 'Entropia de Gibbs', r'S = -k_B \sum_{i} p_i \ln p_i'),
    ('fermi', 'Fermi–Dirac', 'Distribuição de Fermi–Dirac', r'n_{\mathrm{FD}}(\varepsilon) = \frac{1}{e^{\beta(\varepsilon - \mu)} + 1}'),
    ('bose', 'Bose–Einstein', 'Distribuição de Bose–Einstein', r'n_{\mathrm{BE}}(\varepsilon) = \frac{1}{e^{\beta(\varepsilon - \mu)} - 1}'),
    ('grande', 'Ξ', 'Grande função de partição', r'\Xi = \sum_{N} \sum_{i} e^{-\beta (E_i - \mu N)}'),
    ('fase', '∫d³q d³p / h³', 'Integral no espaço de fase', r'\int \frac{\mathrm{d}^3 q\, \mathrm{d}^3 p}{h^3}'),
    ('termodinamica', '(∂S/∂E)_V', 'Derivada termodinâmica', r'\left( \frac{\partial ${S}}{\partial ${E}} \right)_{${V, N}}'),
    ('ising', 'Ising', 'Hamiltoniano de Ising', r'H = -J \sum_{\langle i j \rangle} s_i s_j - h \sum_{i} s_i'),
    ('vizinhos', 'Σ⟨ij⟩', 'Soma sobre primeiros vizinhos', r'\sum_{\langle ${i j} \rangle}'),
    ('correlacao', '⟨sᵢsⱼ⟩', 'Função de correlação', r'\langle s_{${i}}\, s_{${j}} \rangle'),
    ('magnetizacao', 'M = ⟨Σs⟩', 'Magnetização', r'M = \left\langle \sum_{i} s_i \right\rangle'),
    ('susceptibilidade', 'χ = ∂M/∂h', 'Susceptibilidade', r'\chi = \frac{\partial M}{\partial h}'),
    ('critico', 'ξ ∼ |t|^{−ν}', 'Expoente crítico', r'${\xi} \sim |t|^{-${\nu}}'),
    ('landau', 'Landau', 'Energia livre de Landau', r'f(m) = f_0 + a\, m^2 + b\, m^4 - h\, m'),
    ('delta', 'δ(x)', 'Delta de Dirac', r'\delta(${x})'),
    ('produto', '∏', 'Produtório', r'\prod_{${i=1}}^{${N}}'),
]

CAMPOS = [
    ('lagrangiana', 'ℒ', 'Densidade lagrangiana', r'\mathcal{L}'),
    ('acao', 'S = ∫d⁴x ℒ', 'Ação', r'S = \int \mathrm{d}^4 x\, \mathcal{L}'),
    ('klein-gordon', 'ℒ_KG', 'Lagrangiana de Klein–Gordon',
     r'\mathcal{L} = \frac{1}{2} \partial_\mu \phi\, \partial^\mu \phi - \frac{1}{2} m^2 \phi^2'),
    ('dirac', 'ℒ_Dirac', 'Lagrangiana de Dirac', r'\mathcal{L} = \bar{\psi} \left( i \gamma^\mu \partial_\mu - m \right) \psi'),
    ('psibar', 'ψ̄', 'Spinor adjunto', r'\bar{\psi}'),
    ('gama', 'γ^μ', 'Matriz gama', r'\gamma^{${\mu}}'),
    ('barra', 'γ^μ p_μ', 'Contração com gama (p barrado)', r'\gamma^\mu ${p}_\mu'),
    ('campo', 'F_μν', 'Tensor do campo', r'F_{\mu\nu} = \partial_\mu A_\nu - \partial_\nu A_\mu'),
    ('maxwell', 'ℒ_Maxwell', 'Lagrangiana de Maxwell', r'\mathcal{L} = -\frac{1}{4} F_{\mu\nu} F^{\mu\nu}'),
    ('covariante', 'D_μ', 'Derivada covariante de calibre', r'D_\mu = \partial_\mu - i g A_\mu^a T^a'),
    ('yang-mills', 'ℒ_YM', 'Lagrangiana de Yang–Mills', r'\mathcal{L} = -\frac{1}{4} F^a_{\mu\nu} F^{a\,\mu\nu}'),
    ('caminho', '∫𝒟φ e^{iS}', 'Integral de caminho', r'Z = \int \mathcal{D}${\phi}\, e^{i S[${\phi}]}'),
    ('correlador', '⟨Ω|T{φφ}|Ω⟩', 'Função de correlação',
     r'\left\langle \Omega \right| T\left\lbrace ${\phi(x)} ${\phi(y)} \right\rbrace \left| \Omega \right\rangle'),
    ('momento', '∫d⁴k/(2π)⁴', 'Integral no momento', r'\int \frac{\mathrm{d}^4 ${k}}{(2\pi)^4}'),
    ('propagador', 'i/(k²−m²+iε)', 'Propagador escalar', r'\frac{i}{${k}^2 - m^2 + i\epsilon}'),
    ('fourier', 'φ(x) = ∫…', 'Expansão em modos',
     r'\phi(x) = \int \frac{\mathrm{d}^3 p}{(2\pi)^3} \frac{1}{\sqrt{2 E_p}} \left( a_{\vec{p}}\, e^{-i p \cdot x} + a_{\vec{p}}^\dagger\, e^{i p \cdot x} \right)'),
    ('criacao', 'a†_p', 'Operador de criação', r'a^\dagger_{${\vec\{p\}}}'),
    ('canonica', '[φ, π] = iδ³', 'Comutador canônico', r'\left[ \phi(\vec{x}), \pi(\vec{y}) \right] = i \delta^{3}(\vec{x} - \vec{y})'),
    ('normal', ':φφ:', 'Ordenamento normal', r':\! ${\phi\phi} \!:'),
    ('beta', 'β(g)', 'Função beta', r'\beta(g) = \mu \frac{\mathrm{d} g}{\mathrm{d} \mu}'),
    ('dimreg', 'd = 4 − 2ε', 'Regularização dimensional', r'd = 4 - 2\epsilon'),
    ('matriz-s', '⟨f|S|i⟩', 'Elemento da matriz S', r'\left\langle ${f} \middle| S \middle| ${i} \right\rangle'),
]

COMUNS = [
    ('equacao-label', 'eq + label', 'Equação numerada com \\label', '\\begin{equation}\\label{eq:${rotulo}}\n\t${}\n\\end{equation}'),
    ('equacao-estrela', 'eq*', 'Equação sem número', '\\begin{equation*}\n\t${}\n\\end{equation*}'),
    ('align-label', 'align + label', 'Linhas alinhadas, numeradas', '\\begin{align}\\label{eq:${rotulo}}\n\t${} &= ${} \\\\\n\t&= ${}\n\\end{align}'),
    ('align-estrela', 'align*', 'Linhas alinhadas, sem número', '\\begin{align*}\n\t${} &= ${} \\\\\n\t&= ${}\n\\end{align*}'),
    ('figura', 'Figura', 'Figura com legenda e rótulo',
     '\\begin{figure}[htbp]\n\t\\centering\n\t\\includegraphics[width=0.7\\linewidth]{${arquivo}}\n\t\\caption{${legenda}}\n\t\\label{fig:${rotulo}}\n\\end{figure}'),
    ('tabela', 'Tabela', 'Tabela com legenda e rótulo',
     '\\begin{table}[htbp]\n\t\\centering\n\t\\caption{${legenda}}\n\t\\label{tab:${rotulo}}\n\t\\begin{tabular}{${ccc}}\n\t\t\\hline\n\t\t${A} & ${B} & ${C} \\\\\n\t\t\\hline\n\t\t${} &  &  \\\\\n\t\t\\hline\n\t\\end{tabular}\n\\end{table}'),
    ('matriz', '(a b; c d)', 'Matriz 2×2', '\\begin{pmatrix}\n\t${a} & ${b} \\\\\n\t${c} & ${d}\n\\end{pmatrix}'),
    ('casos', 'casos', 'Função por partes', '\\begin{cases}\n\t${} & \\text{se } ${} \\\\\n\t${} & \\text{caso contrário}\n\\end{cases}'),
    ('itemize', '• lista', 'Lista com marcadores', '\\begin{itemize}\n\t\\item ${}\n\\end{itemize}'),
    ('secao', '§ seção', 'Seção com \\label', '\\section{${título}}\\label{sec:${rotulo}}\n'),
    ('subsecao', '§§ subseção', 'Subseção com \\label', '\\subsection{${título}}\\label{sec:${rotulo}}\n'),
    ('subsubsecao', '§§§ subsubseção', 'Subsubseção com \\label', '\\subsubsection{${título}}\\label{sec:${rotulo}}\n'),
]

# matemática de uso geral: fica nos tipos (e não nos comuns, que são só o que serve em qualquer projeto)
MATEMATICA = [
    ('parcial', '∂f/∂x', 'Derivada parcial', r'\frac{\partial ${f}}{\partial ${x}}'),
    ('integral', '∫ₐᵇ', 'Integral definida', r'\int_{${a}}^{${b}} ${f}\, \mathrm{d}${x}'),
    ('soma', 'Σ', 'Somatório', r'\sum_{${n=0}}^{${\infty}}'),
]

def _com_matematica(lista):
    tem = {c[0] for c in lista}
    return lista + [c for c in MATEMATICA if c[0] not in tem]


TIPOS = [
    ('t:newtoniana', 'Mecânica Newtoniana', 'nw', _com_matematica(NEWTONIANA)),
    ('t:relatividade', 'Relatividade Geral', 'rg', _com_matematica(RELATIVIDADE)),
    ('t:quantica', 'Mecânica Quântica', 'mq', _com_matematica(QUANTICA)),
    ('t:estatistica', 'Física Estatística', 'fe', _com_matematica(ESTATISTICA)),
    ('t:campos', 'Teoria Quântica de Campos', 'tc', _com_matematica(CAMPOS)),
]


def _cmd(prefixo, item):
    i, r, n, m = item
    return {'id': 'p:%s:%s' % (prefixo, i), 'rotulo': r, 'nome': n, 'modelo': m}


def padrao():
    return {
        'tipos': [{'id': tid, 'nome': nome, 'comandos': [_cmd(pre, c) for c in cmds]} for tid, nome, pre, cmds in TIPOS],
        'comuns': [_cmd('comum', c) for c in COMUNS],
        'removidos': [],
    }


# padrões que saíram (somem também das listas já salvas)
RETIRADOS = {'p:mq:ket-puro', 'p:comum:parcial', 'p:comum:integral', 'p:comum:soma'}


# um passo: modificadores + tecla; um atalho: até 3 passos separados por espaço ("Ctrl+E L": Ctrl+E e depois L)
_PASSO = r'(Ctrl\+)?(Alt\+)?(Shift\+)?([A-Z0-9]|F\d{1,2}|[\[\];\',./\\`=-])'
ATALHO = re.compile(r'^%s( %s){0,2}$' % (_PASSO, _PASSO))


def _limpar_cmd(c):
    r = {'id': str(c.get('id') or ''), 'rotulo': str(c.get('rotulo') or c.get('nome') or '?')[:40],
         'nome': str(c.get('nome') or '')[:120], 'modelo': str(c.get('modelo') or '')}
    atalho = str(c.get('atalho') or '')
    if atalho and ATALHO.match(atalho):
        r['atalho'] = atalho                # a combinação de teclas que insere o comando (3.8)
    return r


def normalizar(salvo):
    """Aceita a estrutura nova, a lista da versão 1.2 ou None."""
    if isinstance(salvo, list):                     # 1.2: lista única; só os comandos do usuário passam
        return {'tipos': [], 'comuns': [_limpar_cmd(c) for c in salvo if str(c.get('id', '')).startswith('u:')],
                'removidos': []}
    if not isinstance(salvo, dict):
        return None
    return {
        'tipos': [{'id': str(t.get('id')), 'nome': str(t.get('nome') or 'Tipo')[:60],
                   'comandos': [_limpar_cmd(c) for c in t.get('comandos') or [] if c.get('id') and c.get('id') not in RETIRADOS]}
                  for t in salvo.get('tipos') or [] if t.get('id')],
        'comuns': [_limpar_cmd(c) for c in salvo.get('comuns') or [] if c.get('id') and c.get('id') not in RETIRADOS],
        'removidos': [str(x) for x in salvo.get('removidos') or [] if x not in RETIRADOS],
    }


def mesclar(salvo):
    """Estrutura final: a do usuário + tipos e comandos padrão novos que ainda não estão lá (e não foram removidos)."""
    base = padrao()
    s = normalizar(salvo)
    if s is None:
        return base
    removidos = set(s['removidos'])
    ids_tipos = {t['id'] for t in s['tipos']}
    padrao_por_id = {t['id']: t for t in base['tipos']}
    for t in s['tipos']:
        if t['id'] in padrao_por_id:
            tem = {c['id'] for c in t['comandos']}
            t['comandos'] += [c for c in padrao_por_id[t['id']]['comandos'] if c['id'] not in tem and c['id'] not in removidos]
    ordem = [x['id'] for x in base['tipos']]
    for t in base['tipos']:
        if t['id'] not in ids_tipos and t['id'] not in removidos:
            t = dict(t, comandos=[c for c in t['comandos'] if c['id'] not in removidos])
            s['tipos'].insert(min(ordem.index(t['id']), len(s['tipos'])), t)
    tem = {c['id'] for c in s['comuns']}
    s['comuns'] += [c for c in base['comuns'] if c['id'] not in tem and c['id'] not in removidos]
    s['removidos'] = sorted(removidos)
    return s


def ids_padrao():
    p = padrao()
    ids = {t['id'] for t in p['tipos']} | {c['id'] for c in p['comuns']}
    for t in p['tipos']:
        ids |= {c['id'] for c in t['comandos']}
    return ids


def salvar(nova, removidos_antes):
    """Normaliza a estrutura enviada pela página e calcula quais padrões o usuário removeu."""
    s = normalizar(nova) or padrao()
    presentes = {t['id'] for t in s['tipos']} | {c['id'] for c in s['comuns']}
    for t in s['tipos']:
        presentes |= {c['id'] for c in t['comandos']}
    s['removidos'] = sorted((set(removidos_antes or []) | (ids_padrao() - presentes)) - presentes)
    return s


def restaurar(salvo):
    """Tipos e comandos padrão voltam ao original (inclusive os removidos); os do usuário continuam."""
    base = padrao()
    s = normalizar(salvo) or {'tipos': [], 'comuns': []}
    por_id = {t['id']: t for t in s['tipos']}
    for t in base['tipos']:
        t['comandos'] += [c for c in por_id.get(t['id'], {}).get('comandos', []) if c['id'].startswith('u:')]
    base['tipos'] += [t for t in s['tipos'] if t['id'].startswith('u:')]
    base['comuns'] += [c for c in s['comuns'] if c['id'].startswith('u:')]
    return base


# --------------------------------------------------------------------------- tipo de cada projeto
REGRAS_TIPO = [
    ('t:relatividade', r'relatividade|gravita|einstein|cosmolog|buraco|black.?hole|general.?relativ'),
    ('t:estatistica', r'estat[ií]stic|termodin|ising|statistical|thermo'),
    ('t:campos', r'campos|field|qft|yang.?mills|cft|conforme|hologr|\bads\b|dualidade|integrabil|gauge|calibre|cordas|string'),
    ('t:quantica', r'qu[aâ]ntic|quantum|schr[oö]dinger'),
    ('t:newtoniana', r'newton|cl[aá]ssic|mec[aâ]nica|lagrang|hamilton|oscilad'),
]


def detectar_tipo(nome_projeto, amostra=''):
    """Palpite do tipo pelo nome da pasta (e, se não der, por um trecho dos .tex)."""
    for texto in (nome_projeto or '', amostra or ''):
        t = texto.lower()
        for tid, rx in REGRAS_TIPO:
            if re.search(rx, t):
                return tid
    return 't:quantica'


# --------------------------------------------------------------------------- comandos deste projeto (3.8)
# Ficam DENTRO da pasta do projeto (.physicstex-comandos.json, oculto na árvore): vão junto para a nuvem e para o git,
# então aparecem no outro computador. Além dos criados pela pessoa, os \newcommand do próprio projeto viram comandos
# ("detectados"), sem cadastro; os que ela esconder ficam em "ignorados".
ARQ_PROJETO = '.physicstex-comandos.json'


def projeto_ler(pasta):
    import json
    try:
        d = json.loads((Path(pasta) / ARQ_PROJETO).read_text(encoding='utf-8'))
    except (OSError, ValueError):
        d = {}
    if not isinstance(d, dict):
        d = {}
    return {'comandos': [_limpar_cmd(c) for c in d.get('comandos') or [] if isinstance(c, dict) and c.get('id')],
            'ignorados': [str(x) for x in d.get('ignorados') or []]}


def projeto_salvar(pasta, comandos, ignorados):
    import json
    d = {'comandos': [_limpar_cmd(c) for c in comandos or [] if isinstance(c, dict) and c.get('id')],
         'ignorados': sorted({str(x) for x in ignorados or []})}
    arq = Path(pasta) / ARQ_PROJETO
    if not d['comandos'] and not d['ignorados']:
        if arq.exists():
            arq.unlink()
        return d
    tmp = arq.with_suffix('.tmp')
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding='utf-8')
    os.replace(tmp, arq)
    return d


_DEF = re.compile(r'\\(?:re)?newcommand\*?\s*\{?\s*\\([A-Za-z]+)\s*\}?\s*(?:\[(\d)\])?\s*(\[[^\]]*\])?\s*\{', re.S)
_DEF_DOC = re.compile(r'\\(?:New|Renew|Provide)DocumentCommand\s*\{?\s*\\([A-Za-z]+)\s*\}?\s*\{([^}]*)\}')
_OPERADOR = re.compile(r'\\DeclareMathOperator(\*?)\s*\{?\s*\\([A-Za-z]+)\s*\}?\s*\{([^}]*)\}')


# redefinições de layout (cabeçalho, nomes, espaçamento): não são comandos que se escrevem no texto
_LAYOUT = re.compile(r'^(the|label|ps|bib)|mark$|stretch$|name$|default$|width$|^(maketitle|cleardoublepage|footnoterule|thefootnote)$')


def _corpo(texto, i):
    """O conteúdo entre chaves que começa em texto[i] == '{' (equilibrado), cortado."""
    nivel, j = 0, i
    while j < len(texto):
        ch = texto[j]
        if ch == '\\':
            j += 2
            continue
        if ch == '{':
            nivel += 1
        elif ch == '}':
            nivel -= 1
            if nivel == 0:
                return texto[i + 1:j]
        j += 1
    return texto[i + 1:i + 80]


def detectar_macros(pasta, limite=400):
    r"""Os \newcommand, \DeclareMathOperator e \NewDocumentCommand dos .tex do projeto, como comandos prontos:
    \ket com 1 argumento vira \ket{${}} (o Tab passa pelos argumentos)."""
    achados, vistos = [], set()
    pasta = Path(pasta)
    arquivos = []
    for raiz, pastas, nomes in os.walk(pasta):
        pastas[:] = [d for d in pastas if not d.startswith('.') and d not in ('build', 'node_modules')]
        arquivos += [Path(raiz) / n for n in nomes if n.endswith(('.tex', '.sty'))]
        if len(arquivos) > 300:
            break
    for arq in sorted(arquivos):
        try:
            texto = arq.read_text(encoding='utf-8', errors='replace')
        except OSError:
            continue
        texto = re.sub(r'(?<!\\)%.*', '', texto)                  # comentários (blocos inativos dos pacotes, por ex.)
        rel = arq.relative_to(pasta).as_posix()
        defs = []
        for m in _DEF.finditer(texto):
            n = int(m.group(2) or 0)
            obrigatorios = n - 1 if m.group(3) else n
            corpo = _corpo(texto, m.end() - 1)
            defs.append((m.group(1), '\\' + m.group(1) + '{${}}' * max(0, obrigatorios), corpo, corpo))
        for m in _DEF_DOC.finditer(texto):
            n = len(re.findall(r'(?<![+!])\b[mr]\b|\bm\b', m.group(2)))
            defs.append((m.group(1), '\\' + m.group(1) + '{${}}' * n, m.group(2), None))   # corpo do xparse: sem prévia
        for m in _OPERADOR.finditer(texto):
            defs.append((m.group(2), '\\' + m.group(2), m.group(3), '\\operatorname%s{%s}' % (m.group(1), m.group(3))))
        for nome, modelo, corpo, katex in defs:
            if nome in vistos or nome.startswith('@') or _LAYOUT.search(nome):
                continue
            vistos.add(nome)
            resumo = re.sub(r'\s+', ' ', corpo).strip()
            achados.append({'id': 'd:' + nome, 'rotulo': '\\' + nome, 'modelo': modelo, 'detectado': True,
                            'nome': 'Seu \\newcommand (%s)%s' % (rel, ': ' + resumo[:70] if resumo else ''),
                            **({'katex': katex[:2000]} if katex is not None else {})})   # definição para a prévia das fórmulas
            if len(achados) >= limite:
                return achados
    return achados
