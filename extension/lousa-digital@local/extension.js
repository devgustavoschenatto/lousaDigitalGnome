import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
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
};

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
        this._configFile = Gio.File.new_for_path(GLib.build_filenamev([
            GLib.get_user_config_dir(),
            'lousa-digital',
            'config.json',
        ]));

        this._observarConfig();
        this._criarAtor();
        this._criarApplet();
        this._carregarConfig();
    }

    disable() {
        this._destruido = true;
        this._pararArraste();

        if (this._recarregarId !== null && this._recarregarId !== undefined) {
            GLib.source_remove(this._recarregarId);
            this._recarregarId = null;
        }

        if (this._ignorarId !== null && this._ignorarId !== undefined) {
            GLib.source_remove(this._ignorarId);
            this._ignorarId = null;
        }

        if (this._configMonitor !== null && this._configMonitor !== undefined) {
            this._configMonitor.cancel();
            this._configMonitor = null;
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

        this._state = null;
        this._configFile = null;
    }

    _criarAtor() {
        this._ator = new St.Bin({
            style_class: 'lousa-nota',
            reactive: true,
            can_focus: false,
            x_expand: false,
            y_expand: false,
        });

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
        };
    }

    _limitar(valor, minimo, maximo, padrao) {
        if (!Number.isFinite(valor))
            return padrao;
        return Math.max(minimo, Math.min(maximo, Math.round(valor)));
    }

    _aplicarState(state, salvar) {
        this._state = state;
        this._ator.set_style(`background-color: ${state.cor};`);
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
        this._ator.set_style(`background-color: ${cor};`);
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
