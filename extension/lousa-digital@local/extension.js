import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const CORES = [
    {nome: 'Amarelo', valor: '#ffdc28'},
    {nome: 'Verde', valor: '#7ee787'},
    {nome: 'Azul', valor: '#79c0ff'},
    {nome: 'Rosa', valor: '#ff9bce'},
];

const TAMANHOS = [
    {nome: 'Pequeno', largura: 360, altura: 220},
    {nome: 'Médio', largura: 640, altura: 360},
    {nome: 'Grande', largura: 900, altura: 520},
];

const PADRAO = {
    cor: CORES[0].valor,
    largura: TAMANHOS[1].largura,
    altura: TAMANHOS[1].altura,
    x: null,
    y: null,
    fixo: false,
    transparente: false,
};

const MAX_NOTAS = 40;
const MAX_TEXTO_NOTA = 20000;

const NOTAS_PADRAO = {
    notas: [
        {
            id: 'bem-vindo',
            x: 16,
            y: 16,
            largura: 260,
            altura: 170,
            markdown: '# Lousa Digital\n' +
                      '- Edite `~/.config/lousa-digital/notas.json`\n' +
                      '- Use **Markdown** simples\n\n' +
                      'A lousa recarrega sozinha.',
        },
    ],
};

function escaparMarkup(texto) {
    return texto
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

function corClara(hex) {
    const partes = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    if (!partes)
        return '#fff3b0';

    const canais = partes.slice(1).map(canal => {
        const valor = parseInt(canal, 16);
        return Math.round(valor + (255 - valor) * 0.62);
    });

    return `#${canais.map(canal => canal.toString(16).padStart(2, '0')).join('')}`;
}

function markdownInline(texto) {
    let markup = escaparMarkup(texto);
    markup = markup.replace(/`([^`]+)`/g,
        '<span font_family="monospace" background="#e6e6e6">$1</span>');
    markup = markup.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    markup = markup.replace(/\*([^*]+)\*/g, '<i>$1</i>');
    return markup;
}

function markdownParaMarkup(texto) {
    const linhas = String(texto ?? '').replace(/\r\n?/g, '\n').split('\n');
    const partes = [];

    for (const linha of linhas) {
        const bruta = linha.trimEnd();

        if (bruta.trim() === '') {
            partes.push('\n');
            continue;
        }

        const titulo = /^(#{1,3})\s+(.+)$/.exec(bruta);
        if (titulo) {
            const conteudo = markdownInline(titulo[2]);
            if (titulo[1].length === 1)
                partes.push(`<b><big>${conteudo}</big></b>\n`);
            else if (titulo[1].length === 2)
                partes.push(`<b>${conteudo}</b>\n`);
            else
                partes.push(`<i>${conteudo}</i>\n`);
            continue;
        }

        const item = /^\s*[-*+]\s+(.+)$/.exec(bruta);
        if (item) {
            partes.push(`• ${markdownInline(item[1])}\n`);
            continue;
        }

        partes.push(`${markdownInline(bruta)}\n`);
    }

    return partes.join('');
}

const LousaIndicator = GObject.registerClass(
class LousaIndicator extends PanelMenu.Button {
    _init(extension) {
        super._init(0.5, 'Lousa Digital');
        this._extension = extension;
        this._itensCor = [];
        this._itensTamanho = [];

        this.add_child(new St.Label({
            text: 'Lousa',
            y_align: Clutter.ActorAlign.CENTER,
        }));

        this._montarMenu();
    }

    _montarMenu() {
        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('Notas'));

        const novaNota = new PopupMenu.PopupMenuItem('Nova nota');
        novaNota.connect('activate', () => this._extension.novaNota());
        this.menu.addMenuItem(novaNota);

        const editarNotas = new PopupMenu.PopupMenuItem('Editar notas');
        editarNotas.connect('activate', () => this._extension.abrirNotas());
        this.menu.addMenuItem(editarNotas);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('Cor'));
        for (const cor of CORES) {
            const item = new PopupMenu.PopupMenuItem(cor.nome);
            item.connect('activate', () => this._extension.definirCor(cor.valor));
            this.menu.addMenuItem(item);
            this._itensCor.push({item, valor: cor.valor, nome: cor.nome});
        }

        const escolherCor = new PopupMenu.PopupMenuItem('Escolher cor...');
        escolherCor.connect('activate', () => this._extension.abrirSeletorCor());
        this.menu.addMenuItem(escolherCor);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('Aparência'));

        this._transparenteItem = new PopupMenu.PopupSwitchMenuItem(
            'Lousa transparente', PADRAO.transparente);
        this._transparenteToggledId = this._transparenteItem.connect(
            'toggled',
            (_item, state) => this._extension.definirTransparente(state));
        this.menu.addMenuItem(this._transparenteItem);

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('Tamanho'));
        for (const tamanho of TAMANHOS) {
            const item = new PopupMenu.PopupMenuItem(tamanho.nome);
            item.connect('activate', () =>
                this._extension.definirTamanho(tamanho.largura, tamanho.altura));
            this.menu.addMenuItem(item);
            this._itensTamanho.push({item, tamanho});
        }

        this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem('Posição'));

        this._fixoItem = new PopupMenu.PopupSwitchMenuItem(
            'Fixar posição', PADRAO.fixo);
        this._fixoToggledId = this._fixoItem.connect('toggled',
            (_item, state) => this._extension.definirFixo(state));
        this.menu.addMenuItem(this._fixoItem);

        const restaurar = new PopupMenu.PopupMenuItem('Restaurar canto superior');
        restaurar.connect('activate', () => this._extension.restaurarPosicao());
        this.menu.addMenuItem(restaurar);
    }

    sincronizar(state) {
        for (const entrada of this._itensCor) {
            const marcado = entrada.valor === state.cor;
            entrada.item.label.text = `${marcado ? '✓ ' : '   '}${entrada.nome}`;
        }

        for (const entrada of this._itensTamanho) {
            const {largura, altura, nome} = entrada.tamanho;
            const marcado = largura === state.largura && altura === state.altura;
            entrada.item.label.text = `${marcado ? '✓ ' : '   '}${nome}`;
        }

        if (this._fixoToggledId !== undefined) {
            GObject.signal_handler_block(this._fixoItem, this._fixoToggledId);
            this._fixoItem.state = state.fixo;
            GObject.signal_handler_unblock(this._fixoItem, this._fixoToggledId);
        }

        if (this._transparenteToggledId !== undefined) {
            GObject.signal_handler_block(
                this._transparenteItem, this._transparenteToggledId);
            this._transparenteItem.state = state.transparente === true;
            GObject.signal_handler_unblock(
                this._transparenteItem, this._transparenteToggledId);
        }
    }
});

export default class LousaDigitalExtension extends Extension {
    enable() {
        this._destruido = false;
        this._state = {...PADRAO};
        this._arrastando = null;
        this._configMonitor = null;
        this._recarregarId = null;
        this._ignorarMonitor = false;
        this._ignorarId = null;
        this._notesMonitor = null;
        this._recarregarNotasId = null;
        this._ignorarNotasMonitor = false;
        this._ignorarNotasId = null;
        this._notas = {notas: []};
        this._notasAtores = [];
        this._editandoId = null;
        this._editorTexto = null;
        this._editorOriginal = '';
        this._editorKeyId = null;
        this._ultimoCliqueId = null;
        this._ultimoCliqueTempo = 0;
        this._arrastandoNota = null;
        this._notaMotionId = null;
        this._notaReleaseId = null;
        this._redimensionando = null;
        this._redimMotionId = null;
        this._redimReleaseId = null;
        this._configFile = Gio.File.new_for_path(GLib.build_filenamev([
            GLib.get_user_config_dir(),
            'lousa-digital',
            'config.json',
        ]));
        this._notesFile = Gio.File.new_for_path(GLib.build_filenamev([
            GLib.get_user_config_dir(),
            'lousa-digital',
            'notas.json',
        ]));

        this._observarConfig();
        this._observarNotas();
        this._criarAtor();
        this._criarApplet();
        this._carregarConfig();
        this._carregarNotas();
    }

    disable() {
        if (this._editandoId !== null && this._editandoId !== undefined)
            this._salvarEdicao(false);
        this._destruido = true;
        this._pararRedimensionar();
        this._pararArrasteNota();
        this._pararArraste();

        if (this._recarregarId !== null && this._recarregarId !== undefined) {
            GLib.source_remove(this._recarregarId);
            this._recarregarId = null;
        }

        if (this._ignorarId !== null && this._ignorarId !== undefined) {
            GLib.source_remove(this._ignorarId);
            this._ignorarId = null;
        }

        if (this._recarregarNotasId !== null &&
            this._recarregarNotasId !== undefined) {
            GLib.source_remove(this._recarregarNotasId);
            this._recarregarNotasId = null;
        }

        if (this._ignorarNotasId !== null && this._ignorarNotasId !== undefined) {
            GLib.source_remove(this._ignorarNotasId);
            this._ignorarNotasId = null;
        }

        if (this._configMonitor !== null && this._configMonitor !== undefined) {
            this._configMonitor.cancel();
            this._configMonitor = null;
        }

        if (this._notesMonitor !== null && this._notesMonitor !== undefined) {
            this._notesMonitor.cancel();
            this._notesMonitor = null;
        }

        if (this._restackedId !== null && this._restackedId !== undefined) {
            global.display.disconnect(this._restackedId);
            this._restackedId = null;
        }

        if (this._monitoresId !== null && this._monitoresId !== undefined) {
            Main.layoutManager.disconnect(this._monitoresId);
            this._monitoresId = null;
        }

        if (this._pressId !== null && this._pressId !== undefined) {
            this._ator?.disconnect(this._pressId);
            this._pressId = null;
        }

        if (this._indicador !== null && this._indicador !== undefined) {
            this._indicador.destroy();
            this._indicador = null;
        }

        if (this._ator !== null && this._ator !== undefined) {
            this._ator.destroy();
            this._ator = null;
        }

        this._notasAtores = [];
        this._notas = null;
        this._state = null;
        this._configFile = null;
        this._notesFile = null;
    }

    _criarAtor() {
        this._ator = new St.Widget({
            style_class: 'lousa-nota',
            layout_manager: new Clutter.FixedLayout(),
            reactive: true,
            can_focus: false,
            x_expand: false,
            y_expand: false,
        });
        this._ator.set_clip_to_allocation(true);

        this._grupo = global.window_group;
        this._grupo.add_child(this._ator);

        this._restackedId = global.display.connect('restacked', () => {
            this._manterNoFundo();
        });

        this._monitoresId = Main.layoutManager.connect('monitors-changed', () => {
            this._reposicionar();
            this._manterNoFundo();
        });

        this._pressId = this._ator.connect('button-press-event',
            (_ator, event) => this._aoPressionar(event));

        this._manterNoFundo();
    }

    _criarApplet() {
        this._indicador = new LousaIndicator(this);
        Main.panel.addToStatusArea('lousaDigital', this._indicador);
        this._indicador.sincronizar(this._state);
    }

    _observarConfig() {
        this._configMonitor = this._configFile.monitor(
            Gio.FileMonitorFlags.NONE, null);
        this._configMonitor.connect('changed',
            (_monitor, _file, _other, event) => {
                if (this._destruido || this._ignorarMonitor)
                    return;
                if (event === Gio.FileMonitorEvent.CHANGES_DONE_HINT ||
                    event === Gio.FileMonitorEvent.CHANGED)
                    this._agendarRecarga();
            });
    }

    _agendarRecarga() {
        if (this._recarregarId !== null && this._recarregarId !== undefined)
            GLib.source_remove(this._recarregarId);

        this._recarregarId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
            this._recarregarId = null;
            this._carregarConfig();
            return GLib.SOURCE_REMOVE;
        });
    }

    _ignorarGravacao() {
        this._ignorarMonitor = true;
        if (this._ignorarId !== null && this._ignorarId !== undefined)
            GLib.source_remove(this._ignorarId);

        this._ignorarId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 800, () => {
            this._ignorarId = null;
            this._ignorarMonitor = false;
            return GLib.SOURCE_REMOVE;
        });
    }

    abrirSeletorCor() {
        const script = GLib.build_filenamev([this.path, 'escolher_cor.py']);
        try {
            Gio.Subprocess.new(['python3', script], Gio.SubprocessFlags.NONE);
        } catch (error) {
            logError(error, 'Lousa Digital: falha ao abrir seletor de cor');
        }
    }

    _observarNotas() {
        this._notesMonitor = this._notesFile.monitor(
            Gio.FileMonitorFlags.NONE, null);
        this._notesMonitor.connect('changed',
            (_monitor, _file, _other, event) => {
                if (this._destruido || this._ignorarNotasMonitor)
                    return;
                if (event === Gio.FileMonitorEvent.CHANGES_DONE_HINT ||
                    event === Gio.FileMonitorEvent.CHANGED)
                    this._agendarRecargaNotas();
            });
    }

    _agendarRecargaNotas() {
        if (this._recarregarNotasId !== null &&
            this._recarregarNotasId !== undefined)
            GLib.source_remove(this._recarregarNotasId);

        this._recarregarNotasId = GLib.timeout_add(
            GLib.PRIORITY_DEFAULT, 120, () => {
                this._recarregarNotasId = null;
                this._carregarNotas();
                return GLib.SOURCE_REMOVE;
            });
    }

    _ignorarGravacaoNotas() {
        this._ignorarNotasMonitor = true;
        if (this._ignorarNotasId !== null && this._ignorarNotasId !== undefined)
            GLib.source_remove(this._ignorarNotasId);

        this._ignorarNotasId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 800, () => {
            this._ignorarNotasId = null;
            this._ignorarNotasMonitor = false;
            return GLib.SOURCE_REMOVE;
        });
    }

    abrirNotas() {
        try {
            Gio.AppInfo.launch_default_for_uri(this._notesFile.get_uri(), null);
        } catch (error) {
            logError(error, 'Lousa Digital: falha ao abrir notas');
        }
    }

    _carregarNotas() {
        this._notesFile.load_contents_async(null, (file, result) => {
            if (this._destruido)
                return;

            try {
                const [, contents] = file.load_contents_finish(result);
                const dados = JSON.parse(new TextDecoder().decode(contents));
                this._aplicarNotas(dados);
            } catch (error) {
                if (error.code === Gio.IOErrorEnum.NOT_FOUND) {
                    this._aplicarNotas(NOTAS_PADRAO, true);
                } else {
                    logError(error, 'Lousa Digital: falha ao ler notas');
                    this._aplicarNotas(NOTAS_PADRAO);
                }
            }
        });
    }

    _normalizarNotas(dados) {
        const brutos = Array.isArray(dados?.notas)
            ? dados.notas.slice(0, MAX_NOTAS)
            : null;

        if (brutos === null || brutos.length === 0)
            return {notas: NOTAS_PADRAO.notas.map(nota => ({...nota}))};

        const notas = [];
        for (const [indice, bruto] of brutos.entries()) {
            if (bruto === null || typeof bruto !== 'object')
                continue;

            notas.push({
                id: typeof bruto.id === 'string'
                    ? bruto.id.slice(0, 80)
                    : `nota-${indice + 1}`,
                x: this._limitar(Number(bruto.x ?? 16), 0, 3840, 16),
                y: this._limitar(Number(bruto.y ?? 16), 0, 2160, 16),
                largura: this._limitar(Number(bruto.largura ?? 260), 80, 3840, 260),
                altura: this._limitar(Number(bruto.altura ?? 150), 40, 2160, 150),
                markdown: typeof bruto.markdown === 'string'
                    ? bruto.markdown.slice(0, MAX_TEXTO_NOTA)
                    : '',
            });
        }

        return notas.length > 0
            ? {notas}
            : {notas: NOTAS_PADRAO.notas.map(nota => ({...nota}))};
    }

    _aplicarNotas(dados, salvar = false) {
        this._notas = this._normalizarNotas(dados);
        this._renderizarNotas();
        if (salvar)
            this._salvarNotas();
    }

    _renderizarNotas() {
        if (this._ator === null || this._ator === undefined)
            return;

        this._editandoId = null;
        this._editorTexto = null;
        this._editorOriginal = '';

        for (const ator of this._notasAtores)
            ator.destroy();
        this._notasAtores = [];

        for (const nota of this._notas.notas) {
            const rotulo = new St.Label({
                style_class: 'nota-texto',
                text: '',
                can_focus: true,
                x_expand: true,
                y_expand: true,
            });
            rotulo.clutter_text.set({
                ellipsize: Pango.EllipsizeMode.NONE,
                line_wrap: true,
                line_wrap_mode: Pango.WrapMode.WORD_CHAR,
            });

            try {
                rotulo.clutter_text.set_markup(markdownParaMarkup(nota.markdown));
            } catch (error) {
                rotulo.clutter_text.set_text(nota.markdown);
            }

            rotulo.clutter_text.connect('button-press-event', (_texto, event) =>
                this._aoPressionarNota(nota, event));

            const alca = new St.Label({
                text: '≡',
                style_class: 'nota-alca',
                reactive: true,
                can_focus: false,
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
            });
            alca.connect('button-press-event', (_alca, event) =>
                this._iniciarArrasteNota(nota, event));

            const editar = new St.Button({
                label: '✎',
                style_class: 'nota-botao',
            });
            editar.connect('button-press-event', (_botao, event) => {
                if (event.get_button() !== 1)
                    return Clutter.EVENT_PROPAGATE;
                this._iniciarEdicao(nota);
                return Clutter.EVENT_STOP;
            });

            const salvar = new St.Button({
                label: '✓',
                style_class: 'nota-botao',
                visible: false,
            });
            salvar.connect('button-press-event', (_botao, event) => {
                if (event.get_button() !== 1)
                    return Clutter.EVENT_PROPAGATE;
                this._salvarEdicao(false);
                return Clutter.EVENT_STOP;
            });

            const excluir = new St.Button({
                label: '×',
                style_class: 'nota-botao',
            });
            excluir.connect('button-press-event', (_botao, event) => {
                if (event.get_button() !== 1)
                    return Clutter.EVENT_PROPAGATE;
                this._excluirNota(nota.id);
                return Clutter.EVENT_STOP;
            });

            const cabecalho = new St.BoxLayout({
                style_class: 'nota-cabecalho',
                x_expand: true,
            });
            cabecalho.add_child(alca);
            cabecalho.add_child(editar);
            cabecalho.add_child(salvar);
            cabecalho.add_child(excluir);

            const conteudo = new St.BoxLayout({
                vertical: true,
                x_expand: true,
                y_expand: true,
            });
            conteudo.add_child(cabecalho);
            conteudo.add_child(rotulo);
            conteudo.set_size(nota.largura, nota.altura);

            const caixa = new St.Widget({
                style_class: 'nota-caixa',
                layout_manager: new Clutter.FixedLayout(),
                reactive: true,
            });
            caixa._nota = nota;
            caixa._rotulo = rotulo;
            caixa._salvar = salvar;
            caixa._conteudo = conteudo;

            const alcaRedimensionar = new St.Label({
                text: '◢',
                style_class: 'nota-redimensionar',
                reactive: true,
                can_focus: false,
            });
            alcaRedimensionar.connect('button-press-event', (_alca, event) =>
                this._iniciarRedimensionar(nota, event));
            caixa._alcaRedimensionar = alcaRedimensionar;

            caixa.add_child(conteudo);
            caixa.add_child(alcaRedimensionar);
            alcaRedimensionar.set_position(nota.largura - 18, nota.altura - 18);
            caixa.set_size(nota.largura, nota.altura);
            caixa.set_position(nota.x, nota.y);
            caixa.connect('button-press-event', (_caixa, event) =>
                event.get_button() === 1
                    ? Clutter.EVENT_STOP
                    : Clutter.EVENT_PROPAGATE);

            this._ator.add_child(caixa);
            this._notasAtores.push(caixa);
        }

        this._aplicarEstiloNotas();
    }

    _aoPressionarNota(nota, event) {
        if (event.get_button() !== 1)
            return Clutter.EVENT_PROPAGATE;
        if (this._editandoId === nota.id)
            return Clutter.EVENT_PROPAGATE;
        if (this._editandoId !== null && this._editandoId !== nota.id)
            this._salvarEdicao(false);

        const agora = GLib.get_monotonic_time();
        if (this._ultimoCliqueId === nota.id &&
            agora - this._ultimoCliqueTempo < 400000) {
            this._ultimoCliqueId = null;
            this._iniciarEdicao(nota);
            return Clutter.EVENT_STOP;
        }

        this._ultimoCliqueId = nota.id;
        this._ultimoCliqueTempo = agora;
        return Clutter.EVENT_STOP;
    }

    _iniciarEdicao(nota) {
        if (this._editandoId === nota.id)
            return;
        if (this._editandoId !== null && this._editandoId !== undefined)
            this._salvarEdicao(false);

        const caixa = this._notasAtores.find(ator => ator._nota?.id === nota.id);
        if (caixa === undefined)
            return;

        const entrada = new St.Entry({
            text: nota.markdown,
            style_class: 'nota-entrada',
            can_focus: true,
            x_expand: true,
            y_expand: true,
        });
        entrada.clutter_text.set({
            ellipsize: Pango.EllipsizeMode.NONE,
            line_wrap: true,
            line_wrap_mode: Pango.WrapMode.WORD_CHAR,
            single_line_mode: false,
        });
        entrada.clutter_text.set_font_name('Monospace 11');
        entrada.set_size(nota.largura, Math.max(40, nota.altura - 24));

        this._editorKeyId = entrada.clutter_text.connect(
            'key-press-event', (_texto, event) => this._aoTeclarNota(event));

        caixa._conteudo.remove_child(caixa._rotulo);
        caixa._conteudo.add_child(entrada);
        caixa._salvar.visible = true;

        this._ultimoCliqueId = null;
        this._editandoId = nota.id;
        this._editorOriginal = nota.markdown;
        this._editorTexto = entrada.clutter_text;

        GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            if (!this._destruido && this._editorTexto === entrada.clutter_text)
                entrada.grab_key_focus();
            return GLib.SOURCE_REMOVE;
        });
    }

    _aoTeclarNota(event) {
        if (this._editandoId === null || this._editandoId === undefined)
            return Clutter.EVENT_PROPAGATE;

        const simbolo = event.get_key_symbol();
        if (simbolo === Clutter.KEY_Escape) {
            this._salvarEdicao(true);
            return Clutter.EVENT_STOP;
        }

        if (simbolo === Clutter.KEY_Return || simbolo === Clutter.KEY_KP_Enter) {
            if ((event.get_state() & Clutter.ModifierType.CONTROL_MASK) !== 0) {
                this._salvarEdicao(false);
                return Clutter.EVENT_STOP;
            }

            const texto = this._editorTexto;
            if (texto !== null && texto !== undefined) {
                const posicao = texto.get_cursor_position();
                texto.insert_text('\n', posicao);
                texto.set_cursor_position(posicao + 1);
            }
            return Clutter.EVENT_STOP;
        }

        return Clutter.EVENT_PROPAGATE;
    }

    _salvarEdicao(cancelar = false) {
        const id = this._editandoId;
        if (id === null || id === undefined)
            return;

        const texto = cancelar
            ? this._editorOriginal
            : this._editorTexto?.get_text();

        if (this._editorKeyId !== null && this._editorKeyId !== undefined &&
            this._editorTexto !== null && this._editorTexto !== undefined) {
            this._editorTexto.disconnect(this._editorKeyId);
        }

        this._editorKeyId = null;
        this._editandoId = null;
        this._editorTexto = null;
        this._editorOriginal = '';

        const nota = this._notas.notas.find(item => item.id === id);
        if (nota !== undefined && texto !== null && texto !== undefined)
            nota.markdown = String(texto).slice(0, MAX_TEXTO_NOTA);

        this._renderizarNotas();
        this._salvarNotas();
    }

    novaNota() {
        const quantas = this._notas.notas.length;
        if (quantas >= MAX_NOTAS)
            return;

        const nota = {
            id: `nota-${GLib.get_monotonic_time()}`,
            x: 16 + (quantas % 3) * 24,
            y: 16 + (quantas % 3) * 24,
            largura: 260,
            altura: 150,
            markdown: '# Nova nota\n\nEscreva em Markdown.',
        };
        this._notas.notas.push(nota);
        this._renderizarNotas();
        this._salvarNotas();
        this._iniciarEdicao(nota);
    }

    _excluirNota(id) {
        if (this._editandoId === id) {
            this._editandoId = null;
            this._editorTexto = null;
            this._editorOriginal = '';
        }
        if (!this._notas.notas.some(nota => nota.id === id))
            return;

        this._notas.notas = this._notas.notas.filter(nota => nota.id !== id);
        this._renderizarNotas();
        this._salvarNotas();
    }

    _iniciarArrasteNota(nota, event) {
        if (event.get_button() !== 1)
            return Clutter.EVENT_PROPAGATE;
        if (this._editandoId !== null && this._editandoId !== undefined)
            this._salvarEdicao(false);

        const [pontoX, pontoY] = global.get_pointer();
        const [atorX, atorY] = this._ator.get_position();
        this._arrastandoNota = {
            nota,
            deltaX: pontoX - atorX - nota.x,
            deltaY: pontoY - atorY - nota.y,
        };
        this._notaMotionId = global.stage.connect('motion-event',
            (_stage, motion) => this._moverNota(motion));
        this._notaReleaseId = global.stage.connect('button-release-event',
            (_stage, release) => this._soltarNota(release));
        return Clutter.EVENT_STOP;
    }

    _moverNota() {
        if (this._arrastandoNota === null || this._arrastandoNota === undefined)
            return Clutter.EVENT_PROPAGATE;

        const arraste = this._arrastandoNota;
        const [pontoX, pontoY] = global.get_pointer();
        const [atorX, atorY] = this._ator.get_position();
        const x = Math.max(0, Math.min(
            Math.round(pontoX - atorX - arraste.deltaX),
            Math.max(0, this._state.largura - arraste.nota.largura)));
        const y = Math.max(0, Math.min(
            Math.round(pontoY - atorY - arraste.deltaY),
            Math.max(0, this._state.altura - arraste.nota.altura)));

        arraste.nota.x = x;
        arraste.nota.y = y;

        const caixa = this._notasAtores.find(
            ator => ator._nota?.id === arraste.nota.id);
        caixa?.set_position(x, y);
        return Clutter.EVENT_STOP;
    }

    _soltarNota() {
        if (this._arrastandoNota === null || this._arrastandoNota === undefined)
            return Clutter.EVENT_PROPAGATE;
        this._pararArrasteNota();
        this._salvarNotas();
        return Clutter.EVENT_STOP;
    }

    _pararArrasteNota() {
        if (this._notaMotionId !== null && this._notaMotionId !== undefined) {
            global.stage.disconnect(this._notaMotionId);
            this._notaMotionId = null;
        }
        if (this._notaReleaseId !== null && this._notaReleaseId !== undefined) {
            global.stage.disconnect(this._notaReleaseId);
            this._notaReleaseId = null;
        }
        this._arrastandoNota = null;
    }

    _iniciarRedimensionar(nota, event) {
        if (event.get_button() !== 1)
            return Clutter.EVENT_PROPAGATE;
        if (this._editandoId !== null && this._editandoId !== undefined)
            this._salvarEdicao(false);

        const [pontoX, pontoY] = global.get_pointer();
        this._redimensionando = {
            nota,
            inicioX: pontoX,
            inicioY: pontoY,
            largura: nota.largura,
            altura: nota.altura,
        };
        this._redimMotionId = global.stage.connect('motion-event',
            (_stage, motion) => this._moverRedimensionar(motion));
        this._redimReleaseId = global.stage.connect('button-release-event',
            (_stage, release) => this._soltarRedimensionar(release));
        return Clutter.EVENT_STOP;
    }

    _moverRedimensionar() {
        if (this._redimensionando === null || this._redimensionando === undefined)
            return Clutter.EVENT_PROPAGATE;
        if (this._state === null)
            return Clutter.EVENT_PROPAGATE;

        const redim = this._redimensionando;
        const [pontoX, pontoY] = global.get_pointer();
        const largura = Math.max(120, Math.min(
            Math.round(redim.largura + pontoX - redim.inicioX),
            Math.max(120, this._state.largura - redim.nota.x)));
        const altura = Math.max(80, Math.min(
            Math.round(redim.altura + pontoY - redim.inicioY),
            Math.max(80, this._state.altura - redim.nota.y)));

        redim.nota.largura = largura;
        redim.nota.altura = altura;

        const caixa = this._notasAtores.find(
            ator => ator._nota?.id === redim.nota.id);
        if (caixa !== undefined) {
            caixa.set_size(largura, altura);
            caixa._conteudo.set_size(largura, altura);
            caixa._alcaRedimensionar.set_position(largura - 18, altura - 18);
        }
        return Clutter.EVENT_STOP;
    }

    _soltarRedimensionar() {
        if (this._redimensionando === null || this._redimensionando === undefined)
            return Clutter.EVENT_PROPAGATE;
        this._pararRedimensionar();
        this._salvarNotas();
        return Clutter.EVENT_STOP;
    }

    _pararRedimensionar() {
        if (this._redimMotionId !== null && this._redimMotionId !== undefined) {
            global.stage.disconnect(this._redimMotionId);
            this._redimMotionId = null;
        }
        if (this._redimReleaseId !== null && this._redimReleaseId !== undefined) {
            global.stage.disconnect(this._redimReleaseId);
            this._redimReleaseId = null;
        }
        this._redimensionando = null;
    }

    _salvarNotas() {
        this._ignorarGravacaoNotas();

        const conteudo = new TextEncoder().encode(
            `${JSON.stringify(this._notas, null, 2)}\n`);

        const salvar = () => {
            this._notesFile.replace_contents_async(
                conteudo,
                null,
                false,
                Gio.FileCreateFlags.NONE,
                null,
                (file, result) => {
                    if (this._destruido)
                        return;
                    try {
                        file.replace_contents_finish(result);
                    } catch (error) {
                        logError(error, 'Lousa Digital: falha ao salvar notas');
                    }
                }
            );
        };

        const diretorio = this._notesFile.get_parent();
        diretorio.make_directory_async(GLib.PRIORITY_DEFAULT, null, (_dir, result) => {
            if (this._destruido)
                return;
            try {
                diretorio.make_directory_finish(result);
            } catch (error) {
                if (error.code !== Gio.IOErrorEnum.EXISTS) {
                    logError(error, 'Lousa Digital: falha ao criar diretório das notas');
                    return;
                }
            }
            salvar();
        });
    }

    _carregarConfig() {
        this._configFile.load_contents_async(
            null,
            (file, result) => {
                if (this._destruido)
                    return;

                try {
                    const [, contents] = file.load_contents_finish(result);
                    const dados = JSON.parse(new TextDecoder().decode(contents));
                    this._aplicarState(this._normalizar(dados), false);
                } catch (error) {
                    if (error.code === Gio.IOErrorEnum.NOT_FOUND) {
                        this._aplicarState({...PADRAO}, true);
                    } else {
                        logError(error, 'Lousa Digital: falha ao ler configuração');
                        this._aplicarState({...PADRAO}, false);
                    }
                }
            }
        );
    }

    _normalizar(dados) {
        const cor = typeof dados.cor === 'string' && /^#[0-9a-fA-F]{6}$/.test(dados.cor)
            ? dados.cor
            : PADRAO.cor;

        const largura = this._limitar(Number(dados.largura), 160, 3840, PADRAO.largura);
        const altura = this._limitar(Number(dados.altura), 100, 2160, PADRAO.altura);

        const x = Number.isFinite(Number(dados.x)) && dados.x !== null
            ? Number(dados.x)
            : null;
        const y = Number.isFinite(Number(dados.y)) && dados.y !== null
            ? Number(dados.y)
            : null;

        return {
            cor,
            largura,
            altura,
            x,
            y,
            fixo: dados.fixo === true,
            transparente: dados.transparente === true,
        };
    }

    _limitar(valor, minimo, maximo, padrao) {
        if (!Number.isFinite(valor))
            return padrao;
        return Math.max(minimo, Math.min(maximo, Math.round(valor)));
    }

    _aplicarFundo() {
        if (this._state === null || this._ator === null)
            return;

        this._ator.set_style(this._state.transparente
            ? 'background-color: transparent;'
            : `background-color: ${this._state.cor};`);
        this._ator.reactive = !this._state.transparente;
        this._aplicarEstiloNotas();
    }

    _aplicarEstiloNotas() {
        if (this._state === null)
            return;

        const estilo = this._state.transparente
            ? `background-color: ${corClara(this._state.cor)};`
            : '';

        for (const caixa of this._notasAtores)
            caixa.set_style(estilo);
    }

    _aplicarState(state, salvar) {
        this._state = state;
        this._aplicarFundo();
        this._ator.set_size(state.largura, state.altura);
        this._reposicionar();
        this._manterNoFundo();

        if (this._indicador)
            this._indicador.sincronizar(state);

        if (salvar)
            this._salvarConfig();
    }

    _salvarConfig() {
        this._ignorarGravacao();

        const conteudo = new TextEncoder().encode(
            `${JSON.stringify(this._state, null, 2)}\n`);

        const salvar = () => {
            this._configFile.replace_contents_async(
                conteudo,
                null,
                false,
                Gio.FileCreateFlags.NONE,
                null,
                (file, result) => {
                    if (this._destruido)
                        return;
                    try {
                        file.replace_contents_finish(result);
                    } catch (error) {
                        logError(error, 'Lousa Digital: falha ao salvar configuração');
                    }
                }
            );
        };

        const diretorio = this._configFile.get_parent();
        diretorio.make_directory_async(GLib.PRIORITY_DEFAULT, null, (_dir, result) => {
            if (this._destruido)
                return;
            try {
                diretorio.make_directory_finish(result);
            } catch (error) {
                if (error.code !== Gio.IOErrorEnum.EXISTS) {
                    logError(error, 'Lousa Digital: falha ao criar diretório');
                    return;
                }
            }
            salvar();
        });
    }

    _areaUtil() {
        try {
            const indice = Main.layoutManager.primaryIndex ?? 0;
            return Main.layoutManager.getWorkAreaForMonitor(indice);
        } catch (error) {
            return {
                x: 0,
                y: 0,
                width: global.stage.width,
                height: global.stage.height,
            };
        }
    }

    _reposicionar() {
        if (this._ator === null || this._ator === undefined || this._state === null)
            return;

        const area = this._areaUtil();
        const {largura, altura} = this._state;
        let x = this._state.x;
        let y = this._state.y;

        if (x === null || y === null) {
            x = area.x + area.width - largura - 24;
            y = area.y + 24;
        }

        x = Math.max(area.x, Math.min(Math.round(x), area.x + area.width - largura));
        y = Math.max(area.y, Math.min(Math.round(y), area.y + area.height - altura));

        this._ator.set_position(x, y);
    }

    _manterNoFundo() {
        if (this._ator === null || this._ator === undefined)
            return;
        if (this._grupo === null || this._grupo === undefined)
            return;

        try {
            if (this._ator.get_parent() === this._grupo) {
                const indice = Math.min(1, this._grupo.get_children().length - 1);
                this._grupo.set_child_at_index(this._ator, indice);
            }
        } catch (error) {
            logError(error, 'Lousa Digital: falha ao manter no fundo');
        }
    }

    _aoPressionar(event) {
        if (this._state === null || this._state.fixo)
            return Clutter.EVENT_PROPAGATE;
        if (event.get_button() !== 1)
            return Clutter.EVENT_PROPAGATE;

        const [pontoX, pontoY] = global.get_pointer();
        const [atorX, atorY] = this._ator.get_position();

        this._arrastando = {
            deltaX: pontoX - atorX,
            deltaY: pontoY - atorY,
        };

        this._motionId = global.stage.connect('motion-event',
            (_stage, motion) => this._aoMover(motion));
        this._releaseId = global.stage.connect('button-release-event',
            (_stage, release) => this._aoSoltar(release));

        return Clutter.EVENT_STOP;
    }

    _aoMover() {
        if (this._arrastando === null)
            return Clutter.EVENT_PROPAGATE;

        const [pontoX, pontoY] = global.get_pointer();
        const area = this._areaUtil();
        const {largura, altura} = this._state;

        const x = Math.max(area.x, Math.min(
            pontoX - this._arrastando.deltaX, area.x + area.width - largura));
        const y = Math.max(area.y, Math.min(
            pontoY - this._arrastando.deltaY, area.y + area.height - altura));

        this._ator.set_position(x, y);
        return Clutter.EVENT_STOP;
    }

    _aoSoltar() {
        if (this._arrastando === null)
            return Clutter.EVENT_PROPAGATE;

        const [x, y] = this._ator.get_position();
        this._pararArraste();

        this._state.x = Math.round(x);
        this._state.y = Math.round(y);
        this._salvarConfig();
        this._manterNoFundo();

        return Clutter.EVENT_STOP;
    }

    _pararArraste() {
        if (this._motionId !== undefined && this._motionId !== null) {
            global.stage.disconnect(this._motionId);
            this._motionId = null;
        }
        if (this._releaseId !== undefined && this._releaseId !== null) {
            global.stage.disconnect(this._releaseId);
            this._releaseId = null;
        }
        this._arrastando = null;
    }

    definirCor(cor) {
        if (this._state === null)
            return;
        if (!/^#[0-9a-fA-F]{6}$/.test(cor))
            return;

        this._state.cor = cor;
        this._aplicarFundo();
        this._salvarConfig();
        this._indicador?.sincronizar(this._state);
    }

    definirTamanho(largura, altura) {
        if (this._state === null)
            return;

        this._state.largura = this._limitar(largura, 160, 3840, PADRAO.largura);
        this._state.altura = this._limitar(altura, 100, 2160, PADRAO.altura);
        this._ator.set_size(this._state.largura, this._state.altura);
        this._reposicionar();
        this._manterNoFundo();
        this._salvarConfig();
        this._indicador?.sincronizar(this._state);
    }

    definirFixo(fixo) {
        if (this._state === null)
            return;

        this._state.fixo = fixo === true;
        this._salvarConfig();
        this._indicador?.sincronizar(this._state);
    }

    definirTransparente(transparente) {
        if (this._state === null)
            return;
        if (this._editandoId !== null && this._editandoId !== undefined)
            this._salvarEdicao(false);

        this._state.transparente = transparente === true;
        this._aplicarFundo();
        this._salvarConfig();
        this._indicador?.sincronizar(this._state);
    }

    restaurarPosicao() {
        if (this._state === null)
            return;

        this._state.x = null;
        this._state.y = null;
        this._reposicionar();
        this._manterNoFundo();
        this._salvarConfig();
    }
}
