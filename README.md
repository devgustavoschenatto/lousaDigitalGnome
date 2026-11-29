# Lousa Digital

Protótipo de uma lousa digital persistente para o desktop GNOME.  
Nesta fase, o foco é validar integração, aparência e controles básicos.

**Estado atual:** protótipo visual funcional.  
**Extensão:** `lousa-digital@local`, versão 2.

## Sistema alvo

- Debian 13 (Trixie)
- GNOME Shell 48.7
- Wayland
- GJS 1.82.3
- GTK4 4.18.6
- Libadwaita 1.7.6
- Python 3 com PyGObject

## O que a lousa faz hoje

- Fica atrás das janelas, apenas na área de trabalho.
- Aparece ao usar `Super+D`.
- Tem aparência limpa, sem borda ou botões.
- Mostra um applet `Lousa` no painel do GNOME.
- Escolhe entre quatro cores predefinidas.
- Abre um seletor GTK para cor personalizada.
- Escolhe três tamanhos predefinidos.
- Permite arrastar para reposicionar.
- Permite fixar a posição.
- Restaura a lousa ao canto superior direito.
- Salva cor, tamanho, posição e estado em JSON.

A configuração fica em:

```text
~/.config/lousa-digital/config.json
```

Exemplo:

```json
{
  "cor": "#ffdc28",
  "largura": 640,
  "altura": 360,
  "x": null,
  "y": null,
  "fixo": false
}
```

`x` e `y` nulos significam canto superior direito.

## Menu do applet

Clique em `Lousa` no painel.

- `Amarelo`, `Verde`, `Azul`, `Rosa`: cores rápidas.
- `Escolher cor...`: abre o seletor GTK.
- `Pequeno`, `Médio`, `Grande`: tamanhos predefinidos.
- `Fixar posição`: bloqueia o arraste.
- `Restaurar canto superior`: volta à posição padrão.

Para mover:

1. Use `Super+D` para mostrar a área de trabalho.
2. Deixe `Fixar posição` desligado.
3. Arraste a lousa com o botão esquerdo.

## Estrutura do projeto

```text
extension/lousa-digital@local/
├── extension.js       # extensão GNOME Shell: ator, applet e ajustes
├── metadata.json      # identidade da extensão
├── stylesheet.css     # estilo mínimo da lousa
└── escolher_cor.py    # diálogo GTK de cor personalizada

tools/
├── lousa.py           # janela GTK4 isolada, usada em testes
└── escolher_cor.py    # cópia fonte do seletor de cor

docs/
├── localizacao-lousa.svg
├── lousa-clean.png
└── lousa-applet.png
```

## Instalação

A extensão já está instalada em:

```text
~/.local/share/gnome-shell/extensions/lousa-digital@local
```

Para empacotar e reinstalar:

```sh
gnome-extensions pack extension/lousa-digital@local \
  --extra-source=escolher_cor.py \
  --out-dir=/tmp/opencode \
  --force

gnome-extensions install /tmp/opencode/lousa-digital@local.shell-extension.zip --force
gnome-extensions enable lousa-digital@local
```

Após mudanças em `extension.js`, reinicie a sessão:

```sh
gnome-session-quit --logout --no-prompt
```

O GNOME Shell mantém o módulo da extensão em cache.  
Por isso, `disable` e `enable` não recarregam código novo.

## Verificação

```sh
gnome-extensions info lousa-digital@local
journalctl --user -f
```

O esperado é:

```text
Habilitado: Sim
Estado: ACTIVE
```

Sem erros `JS ERROR` relacionados à lousa.

## Decisões técnicas

- A lousa é um ator `St.Bin` do GNOME Shell.
- Fica em `global.window_group`, índice 1.
- Assim fica acima do papel de parede e abaixo das janelas.
- A extensão observa `config.json` com `Gio.FileMonitor`.
- O seletor de cor roda em processo separado.
- A extensão usa chamadas assíncronas para arquivos.
- `disable()` limpa sinais, monitor, ator e applet.

## Limitações atuais

- Não há editor de texto.
- Não há notas persistidas ainda.
- Não há múltiplos monitores.
- A posição é em pixels absolutos.
- Não há atalhos próprios.
- Não há integração com arquivos Markdown/JSON.

## Próximas fases

1. Editor GTK4/Libadwaita para conteúdo da lousa.
2. Persistência de notas.
3. Suporte a múltiplos monitores.
4. Atalhos e exportação.

## Escopo

- Nenhuma dependência do sistema foi instalada.
- Nenhuma configuração do sistema foi alterada.
- Apenas arquivos do projeto e configuração do usuário foram criados.
