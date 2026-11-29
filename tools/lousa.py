import argparse
import json
import sys
from pathlib import Path

import gi

gi.require_version("Gio", "2.0")
gi.require_version("GLib", "2.0")
gi.require_version("Gdk", "4.0")
gi.require_version("Gtk", "4.0")

from gi.repository import Gdk, Gio, GLib, Gtk


CONFIG_PATH = Path.home() / ".config" / "lousa-digital" / "config.json"
PADRAO = {
    "cor": "#ffdc28",
    "largura": 640,
    "altura": 360,
}


def garantir_config():
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    if not CONFIG_PATH.exists():
        CONFIG_PATH.write_text(json.dumps(PADRAO, indent=2) + "\n", encoding="utf-8")


def carregar_config():
    garantir_config()

    try:
        dados = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as erro:
        print(f"Configuração inválida, usando padrões: {erro}", file=sys.stderr)
        dados = {}

    rgba = Gdk.RGBA()
    cor = str(dados.get("cor", PADRAO["cor"]))
    if not rgba.parse(cor):
        print(f"Cor inválida: {cor}. Usando {PADRAO['cor']}.", file=sys.stderr)
        cor = PADRAO["cor"]

    try:
        largura = max(160, min(3840, int(dados.get("largura", PADRAO["largura"]))))
        altura = max(100, min(2160, int(dados.get("altura", PADRAO["altura"]))))
    except (TypeError, ValueError) as erro:
        print(f"Tamanho inválido, usando padrões: {erro}", file=sys.stderr)
        largura = PADRAO["largura"]
        altura = PADRAO["altura"]

    return cor, largura, altura


def salvar_config(cor=None, largura=None, altura=None):
    atual = carregar_config()
    dados = {
        "cor": cor if cor is not None else atual[0],
        "largura": largura if largura is not None else atual[1],
        "altura": altura if altura is not None else atual[2],
    }
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_PATH.write_text(json.dumps(dados, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(dados, ensure_ascii=False, indent=2))
    print(f"Arquivo: {CONFIG_PATH}")


def main():
    parser = argparse.ArgumentParser(description="Lousa Digital: janelavisual clean")
    parser.add_argument("--cor", help="Cor de fundo, exemplo: '#ffdc28'")
    parser.add_argument("--largura", type=int, help="Largura em pixels")
    parser.add_argument("--altura", type=int, help="Altura em pixels")
    args = parser.parse_args()

    if args.cor is not None or args.largura is not None or args.altura is not None:
        salvar_config(args.cor, args.largura, args.altura)
        return

    app = Gtk.Application(application_id="com.local.lousa")
    estado = {"cor": None, "largura": None, "altura": None, "provider": None, "reload": None}

    def aplicar(window):
        cor, largura, altura = carregar_config()
        estado.update(cor=cor, largura=largura, altura=altura)

        display = Gdk.Display.get_default()
        if estado["provider"] is not None:
            Gtk.StyleContext.remove_provider_for_display(display, estado["provider"])

        provider = Gtk.CssProvider()
        provider.load_from_data(f".lousa {{ background-color: {cor}; }}".encode())
        Gtk.StyleContext.add_provider_for_display(
            display, provider, Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION
        )
        estado["provider"] = provider

        window.set_size_request(largura, altura)
        window.set_default_size(largura, altura)
        window.present()

    def recarregar(window):
        aplicar(window)
        estado["reload"] = None
        return GLib.SOURCE_REMOVE

    def ao_alterar(_monitor, _file, _other, _event):
        if estado["reload"] is not None:
            GLib.source_remove(estado["reload"])
        estado["reload"] = GLib.timeout_add(120, recarregar, window)

    def on_activate(_app):
        nonlocal window
        window = Gtk.ApplicationWindow(application=app)
        window.set_title("Lousa Digital")
        window.set_decorated(False)
        window.set_deletable(False)
        window.set_resizable(False)
        window.set_can_focus(False)
        window.add_css_class("lousa")
        window.connect("close-request", lambda *_: True)
        aplicar(window)
        window.present()

        monitor = Gio.File.new_for_path(str(CONFIG_PATH)).monitor(
            Gio.FileMonitorFlags.WATCH_MOVES, None
        )
        monitor.connect("changed", ao_alterar)
        app._monitor_lousa = monitor

    window = None
    app.connect("activate", on_activate)
    app.run(None)


if __name__ == "__main__":
    main()
