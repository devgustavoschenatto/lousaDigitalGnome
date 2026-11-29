# Lousa Digital

Protótipo de uma lousa digital persistente para o desktop GNOME, parecido com sticky notes, ou demais apps com funcionalidades parecidas.
Nesta fase, o foco é validar integração, aparência e controles básicos.

**Estado atual:** notas editáveis e redimensionáveis, com modo transparente.  
**Extensão:** `lousa-digital@local`, versão 11.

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
- Mostra várias notas soltas, posicionadas livremente.
- Edita cada nota na própria lousa, com Markdown puro.
- Arrasta cada nota pela alça no topo.
- Redimensiona cada nota pelo canto inferior direito.
- Cria e exclui notas pelo applet e pela barra da nota.
- Renderiza Markdown simples: títulos, listas, negrito, itálico e código.
- Esconde a lousa no modo transparente, deixando só as notas coloridas.
- Recarrega as notas automaticamente ao salvar o arquivo.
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
  "fixo": false,
  "transparente": false
}
```

`x` e `y` nulos significam canto superior direito.  
`transparente: true` esconde a lousa e mantém só as notas.

### Notas

As notas ficam em um único arquivo JSON:

```text
~/.config/lousa-digital/notas.json
```

Um único arquivo evita múltiplos `FileMonitor` e leituras espalhadas.  
A extensão usa leitura assíncrona e recarrega com debounce de 120 ms.

Exemplo:

```json
{
  "notas": [
    {
      "id": "tarefas",
      "x": 16,
      "y": 16,
      "largura": 300,
      "altura": 140,
      "markdown": "## Tarefas\n- Editar `notas.json`\n- Usar **negrito**"
    }
  ]
}
```

Veja `docs/notas.exemplo.json` para um exemplo com duas notas.

- `x` e `y` são relativos ao canto superior da lousa.
- `largura` e `altura` são em pixels.
- `markdown` aceita `#`, `##`, `###`, `-`, `**`, `*` e `` ` ``.
- O arquivo é criado na primeira execução, se não existir.
- Limites: 40 notas e 20.000 caracteres por nota.

### Editar e organizar na lousa

Mostre a área de trabalho com `Super+D`.

- **Botão `✎` no topo**: abre o texto Markdown para edição.
- **Duplo clique no texto** também abre a edição.
- **Escreva Markdown** diretamente: `#`, `**`, `*`, `-` e `` ` ``.
- **Ctrl+Enter** ou `✓`: salva e renderiza.
- **Esc**: cancela a edição.
- **Alça `≡` no topo**: arrasta a nota dentro da lousa.
- **Canto `◢`**: redimensiona a nota.
- **`×` no topo**: exclui a nota.

A edição inline mostra o Markdown cru em um `St.Entry` multilinha.  
`single_line_mode: false` permite várias linhas.  
`Enter` insere `\n` explicitamente, sem depender de `Alt+Enter`.  
`Ctrl+Enter` ou `✓` salva.

### Modo transparente

Ative `Lousa transparente` no menu do applet.

- O fundo da lousa desaparece.
- As notas ficam com um tom claro da cor escolhida.
- Cliques no fundo passam para a área de trabalho.
- As notas continuam editáveis, arrastáveis e redimensionáveis.

A cor das notas acompanha a cor escolhida no applet.

## Menu do applet

Clique em `Lousa` no painel.

- `Nova nota`: cria uma nota já em edição.
- `Editar notas`: abre `notas.json` no app padrão.
- `Amarelo`, `Verde`, `Azul`, `Rosa`: cores rápidas.
- `Escolher cor...`: abre o seletor GTK.
- `Lousa transparente`: esconde a lousa e deixa só as notas.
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
├── lousa-applet.png
└── notas.exemplo.json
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

- A lousa é um ator `St.Widget` com `Clutter.FixedLayout`.
- Fica em `global.window_group`, índice 1.
- Assim fica acima do papel de parede e abaixo das janelas.
- Cada nota é um `St.Widget` com layout fixo, filho da lousa.
- O cabeçalho tem alça de arraste, editar, salvar e excluir.
- O canto inferior direito redimensiona a nota.
- Edição inline troca o rótulo por um `St.Entry` focável.
- `single_line_mode: false` permite várias linhas na edição.
- O foco é garantido com `grab_key_focus()` no próximo ciclo da main loop.
- O botão `✎` evita depender de duplo clique no texto.
- Duplo clique é detectado por tempo, sem API de clique do Clutter.
- Markdown é convertido para Pango markup sem HTML.
- Quebra de linha usa `line_wrap` com `ellipsize: NONE`.
- No modo transparente, o ator da lousa fica `reactive: false`.
- As notas usam um tom claro da cor escolhida, calculado em `corClara()`.
- A cor das notas é aplicada por estilo inline em cada `St.Widget`.
- `config.json` e `notas.json` usam `Gio.FileMonitor`.
- Recargas são agrupadas com debounce de 120 ms.
- Gravações próprias são ignoradas por 800 ms.
- O seletor de cor roda em processo separado.
- A extensão usa chamadas assíncronas para arquivos.
- `disable()` limpa sinais, monitores, temporizadores, ator e applet.

## Limitações atuais

- Markdown é um subconjunto simples.
- Não há toolbar de formatação; os marcadores são digitados.
- O redimensionamento é só pelo canto inferior direito.
- Não há múltiplos monitores.
- A posição da lousa é em pixels absolutos.
- Não há exportação.

## Próximas fases

1. Toolbar de formatação opcional.
2. Redimensionamento por todas as bordas.
3. Suporte a múltiplos monitores.
4. Exportação e atalhos globais.

## Escopo

- Nenhuma dependência de runtime foi instalada no projeto.
- O GitHub CLI foi instalado apenas para publicar o repositório.
- Apenas arquivos do projeto e configuração do usuário foram criados.
