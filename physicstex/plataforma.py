"""Camada de compatibilidade multiplataforma (Linux e Windows) para o PhysicsTEX.

Centraliza chamadas específicas do sistema operacional para manter o restante do
código limpo e 100% compatível com Linux (GTK 4) e Windows (WebView2).
"""
import ctypes
import os
import platform
import shutil
import signal
import subprocess
import sys
import webbrowser
from pathlib import Path

WINDOWS = sys.platform == 'win32'

CREATE_NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
CREATE_NEW_PROCESS_GROUP = getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0)
DETACHED_PROCESS = getattr(subprocess, 'DETACHED_PROCESS', 0)
CREATE_NEW_CONSOLE = getattr(subprocess, 'CREATE_NEW_CONSOLE', 0)

_RESERVADOS_WIN = frozenset(
    {'CON', 'PRN', 'AUX', 'NUL'}
    | {f'COM{i}' for i in range(1, 10)}
    | {f'LPT{i}' for i in range(1, 10)}
)


def run_kwargs():
    """Kwargs extras para subprocess.run em segundo plano (evita piscar console no Windows)."""
    return {'creationflags': CREATE_NO_WINDOW} if WINDOWS else {}


def popen_kwargs(nova_sessao=False, destacado=False):
    """Kwargs extras para subprocess.Popen em segundo plano."""
    if not WINDOWS:
        return {'start_new_session': True} if (nova_sessao or destacado) else {}
    flags = CREATE_NO_WINDOW
    if nova_sessao:
        flags |= CREATE_NEW_PROCESS_GROUP
    if destacado:
        flags |= DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
    return {'creationflags': flags}


def matar_arvore(proc, espera=3):
    """Encerra `proc` e toda a árvore de processos filhos no Linux e no Windows."""
    if not proc or proc.poll() is not None:
        return
    if WINDOWS:
        try:
            subprocess.run(
                ['taskkill', '/F', '/T', '/PID', str(proc.pid)],
                capture_output=True, timeout=max(5, espera + 2),
                creationflags=CREATE_NO_WINDOW,
            )
        except (OSError, subprocess.SubprocessError):
            try:
                proc.terminate()
                proc.wait(timeout=espera)
            except (OSError, subprocess.SubprocessError):
                try:
                    proc.kill()
                except OSError:
                    pass
        try:
            proc.wait(timeout=espera)
        except (OSError, subprocess.SubprocessError):
            pass
        return

    try:
        os.killpg(proc.pid, signal.SIGTERM)
        proc.wait(timeout=espera)
    except (ProcessLookupError, subprocess.TimeoutExpired, PermissionError, OSError):
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError, OSError):
            try:
                proc.kill()
            except OSError:
                pass


def mover_para_lixeira(caminho):
    """Envia arquivo ou pasta para a lixeira do sistema. Levanta LookupError('SEM_LIXEIRA: ...') se falhar."""
    p = Path(caminho)
    if WINDOWS:
        class _SHFILEOPSTRUCTW(ctypes.Structure):
            _fields_ = [
                ('hwnd', ctypes.c_void_p),
                ('wFunc', ctypes.c_uint),
                ('pFrom', ctypes.c_wchar_p),
                ('pTo', ctypes.c_wchar_p),
                ('fFlags', ctypes.c_uint16),
                ('fAnyOperationsAborted', ctypes.c_int),
                ('hNameMappings', ctypes.c_void_p),
                ('lpszProgressTitle', ctypes.c_wchar_p),
            ]

        FO_DELETE = 3
        FOF_SILENT = 0x0004
        FOF_NOCONFIRMATION = 0x0010
        FOF_ALLOWUNDO = 0x0040
        FOF_NOERRORUI = 0x0400

        op = _SHFILEOPSTRUCTW()
        op.hwnd = None
        op.wFunc = FO_DELETE
        op.pFrom = os.path.abspath(str(p)) + '\0\0'
        op.pTo = None
        op.fFlags = FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT
        res = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(op))
        if res != 0 or op.fAnyOperationsAborted:
            raise LookupError('SEM_LIXEIRA: código %s' % res)
        return

    try:
        from gi.repository import Gio
        Gio.File.new_for_path(str(p)).trash(None)
    except ImportError:
        try:
            r = subprocess.run(['gio', 'trash', str(p)], capture_output=True, text=True)
        except FileNotFoundError:
            raise LookupError('SEM_LIXEIRA: gio não encontrado')
        if r.returncode != 0:
            raise LookupError('SEM_LIXEIRA: ' + r.stderr.strip())
    except Exception as erro:
        raise LookupError('SEM_LIXEIRA: %s' % getattr(erro, 'message', erro))


def abrir_externo(caminho):
    """Abre um arquivo ou pasta com o aplicativo padrão do sistema."""
    p = str(caminho)
    if WINDOWS:
        os.startfile(p)
        return
    subprocess.Popen(['xdg-open', p], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


def abrir_url(url):
    """Abre uma URL http(s) ou mailto no navegador padrão."""
    if WINDOWS:
        try:
            os.startfile(url)
        except OSError:
            webbrowser.open(url)
        return
    subprocess.Popen(['xdg-open', url], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)


def mostrar_na_pasta(caminho):
    """Abre o gerenciador de arquivos destacando o arquivo/pasta."""
    p = Path(caminho)
    if WINDOWS:
        norm = os.path.normpath(str(p))
        if p.is_file():
            subprocess.Popen(['explorer.exe', '/select,' + norm])
        else:
            os.startfile(norm if p.is_dir() else os.path.normpath(str(p.parent)))
        return

    uri = p.as_uri()
    r = subprocess.run(
        ['gdbus', 'call', '--session', '--dest', 'org.freedesktop.FileManager1',
         '--object-path', '/org/freedesktop/FileManager1',
         '--method', 'org.freedesktop.FileManager1.ShowItems', "['%s']" % uri, ''],
        capture_output=True, timeout=10,
    ) if shutil.which('gdbus') else None
    if not r or r.returncode != 0:
        subprocess.Popen(['xdg-open', str(p if p.is_dir() else p.parent)], stdout=subprocess.DEVNULL,
                         stderr=subprocess.DEVNULL, start_new_session=True)


def executavel_gs():
    """Nome/caminho do Ghostscript disponível (gswin64c/gswin32c no Windows, gs no Linux)."""
    if WINDOWS:
        for nome in ('gswin64c', 'gswin32c', 'gs'):
            if shutil.which(nome):
                return nome
        return 'gswin64c'
    return 'gs'


def nome_sistema():
    """Descrição legível do sistema operacional."""
    if WINDOWS:
        try:
            v = sys.getwindowsversion()
            edicao = 'Windows 11' if v.major == 10 and v.build >= 22000 else f'Windows {v.major}'
            return f'{edicao} (build {v.build})'
        except AttributeError:
            return platform.platform()
    try:
        for linha in Path('/etc/os-release').read_text(encoding='utf-8', errors='replace').splitlines():
            if linha.startswith('PRETTY_NAME='):
                return linha.split('=', 1)[1].strip().strip('"')
    except OSError:
        pass
    return platform.system() or 'Linux'


def sessao_sistema():
    if WINDOWS:
        return 'Windows / WebView2'
    return ' / '.join(x for x in (os.environ.get('XDG_CURRENT_DESKTOP'), os.environ.get('XDG_SESSION_TYPE')) if x)


def nome_pasta_invalido(nome):
    """True se o nome não é seguro para pasta/arquivo no sistema atual."""
    if not nome or '/' in nome or '\\' in nome or nome in ('.', '..'):
        return True
    if WINDOWS:
        if any(ch in nome for ch in '<>:"|?*') or nome.endswith((' ', '.')):
            return True
        if nome.split('.')[0].upper() in _RESERVADOS_WIN:
            return True
    return False


def pasta_dados_usuario():
    """Diretório de dados persistentes do aplicativo (recuperação da nuvem, etc.)."""
    if WINDOWS:
        base = os.environ.get('LOCALAPPDATA') or str(Path.home() / 'AppData' / 'Local')
        return Path(base) / 'physicstex'
    base = os.environ.get('XDG_DATA_HOME') or str(Path.home() / '.local' / 'share')
    return Path(base) / 'physicstex'


def atualizar_path_windows():
    """Recarrega o PATH do registro do Windows no processo atual (para enxergar programas recém-instalados pelo winget)."""
    if not WINDOWS:
        return
    try:
        import winreg
    except ImportError:
        return
    atuais = [p for p in os.environ.get('PATH', '').split(os.pathsep) if p]
    vistos = {os.path.normcase(os.path.normpath(p)) for p in atuais}
    fontes = (
        (winreg.HKEY_LOCAL_MACHINE, r'SYSTEM\CurrentControlSet\Control\Session Manager\Environment'),
        (winreg.HKEY_CURRENT_USER, r'Environment'),
    )
    mudou = False
    for raiz, sub in fontes:
        try:
            with winreg.OpenKey(raiz, sub) as chave:
                valor, _ = winreg.QueryValueEx(chave, 'Path')
        except OSError:
            continue
        for item in str(valor or '').split(os.pathsep):
            expandido = os.path.expandvars(item.strip())
            if not expandido:
                continue
            chave_norm = os.path.normcase(os.path.normpath(expandido))
            if chave_norm not in vistos:
                atuais.append(expandido)
                vistos.add(chave_norm)
                mudou = True
    if mudou:
        os.environ['PATH'] = os.pathsep.join(atuais)


def caminho_com_extensao(nome):
    """Procura executável com ou sem extensões executáveis do Windows."""
    achado = shutil.which(nome)
    if achado:
        return achado
    if WINDOWS:
        atualizar_path_windows()
        achado = shutil.which(nome)
        if achado:
            return achado
        for ext in ('.exe', '.cmd', '.bat'):
            achado = shutil.which(nome + ext)
            if achado:
                return achado
    return None


def abrir_terminal_windows(comando_ps):
    """Abre um terminal visível do Windows rodando um comando PowerShell."""
    script = (
        f"& {{ {comando_ps} }}; "
        "if ($LASTEXITCODE -eq 0 -or $?) { "
        "Write-Host ''; Write-Host 'Pronto! Pode voltar ao PhysicsTEX (esta janela fecha sozinha).' -ForegroundColor Green; "
        "Start-Sleep -Seconds 3 "
        "} else { "
        "Write-Host ''; Read-Host 'Algo deu errado (veja acima). Aperte Enter para fechar esta janela' "
        "}"
    )
    ps = shutil.which('pwsh') or shutil.which('powershell') or 'powershell.exe'
    wt = shutil.which('wt')
    if wt:
        subprocess.Popen([wt, ps, '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script])
        return True
    subprocess.Popen(
        [ps, '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script],
        creationflags=CREATE_NEW_CONSOLE,
    )
    return True
