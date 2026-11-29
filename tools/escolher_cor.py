import json
from pathlib import Path

import gi

gi.require_version("Gdk", "4.0")
gi.require_version("Gio", "2.0")
gi.require_version("GLib", "2.0")
gi.require_version("Gtk", "4.0")

from gi.repository import Gdk, Gio, GLib, Gtk


CONFIG_PATH = Path(GLib.get_user_config_dir()) / "lousa-digital" / "config.json"
PADRAO = "#ffdc28"


def carregar_cor():
    try:
        dados = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
        cor = str(dados.get("cor", PADRAO))
    except (OSError, json.JSONDecodeError):
        cor = PADRAO

    rgba = Gdk.RGBA()
    if not rgba.parse(cor):
        rgba.parse(PADRAO)
    return rgba


def para_hex(rgba):
    return "#{:02x}{:02x}{:02x}".format(
        round(rgba.red * 255),
        round(rgba.green * 255),
        round(rgba.blue * 255),
    )


def salvar_cor(cor):
    try:
        dados = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        dados = {}

    dados["cor"] = cor
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    CONFIG_PATH.write_text(json.dumps(dados, indent=2) + "\n", encoding="utf-8")
    print(cor)


def main():
    Gtk.init()
    loop = GLib.MainLoop.new(None, False)
    dialogo = Gtk.ColorDialog()

    def concluido(_dialogo, resultado, *_args):
        rgba = _dialogo.choose_rgba_finish(resultado)
        if rgba is not None:
            salvar_cor(para_hex(rgba))
        loop.quit()

    dialogo.choose_rgba(None, carregar_cor(), None, concluido, None)
    loop.run()


if __name__ == "__main__":
    main()
