# MargePDF

Aplicativo para juntar arquivos PDF direto no navegador ou como aplicativo desktop para Windows (`.exe`). Todo o processamento acontece localmente no seu computador — nenhum arquivo é enviado para servidores externos.

## Funcionalidades

- **Reordenação flexível:** arraste e solte (`drag & drop`), use as setas `↑` / `↓` ou ordene rapidamente por nome (`A–Z`, `Z–A`), tamanho, data ou invertendo a fila.
- **Controle por arquivo:** miniatura da primeira página, rotação em 90°, duplicação, remoção e intervalo de páginas (ex.: `1-3, 5`).
- **Seleção visual de páginas:** clique na miniatura ou em **Visualizar** para marcar/desmarcar páginas individualmente.
- **Opções do PDF final:**
  - Nome personalizado do arquivo de saída
  - Padronização de tamanho (`Original`, `A4 Retrato`, `A4 Paisagem`, `Carta / Letter`)
  - Numeração de páginas no rodapé (simples, `1 / N` ou `Página 1 de N`)
  - Página em branco entre arquivos
  - Ajuste para frente e verso (adiciona verso em branco em arquivos com páginas ímpares)
  - Página de índice automática com a página inicial de cada documento
  - Título nos metadados

## Como executar

### No navegador
```bash
npm start
```
Abra `http://127.0.0.1:4173`.

### Como app desktop (Electron)
```bash
npm run desktop
```

## Como gerar o `.exe` (Windows)
```bash
npm run build:exe
```
O executável portátil é gerado em `dist/MargePDF.exe`.

## Atualizações e publicação de novas versões

O aplicativo desktop verifica automaticamente (e também pelo botão **Verificar atualização**) se existe uma versão mais recente nas [Releases do GitHub](https://github.com/Mekuruwi/MargePDF/releases). Quando encontra uma versão nova, exibe um aviso no topo com link direto para baixar o novo `MargePDF.exe`.

Para lançar uma versão nova automaticamente via GitHub Actions:
1. Atualize o campo `"version"` no `package.json` (ex.: `1.1.0`).
2. Faça commit e envie a tag correspondente:
   ```bash
   git add package.json
   git commit -m "chore: release v1.1.0"
   git tag v1.1.0
   git push && git push --tags
   ```
O workflow `.github/workflows/release.yml` compila o `MargePDF.exe` em um runner Windows e publica a Release automaticamente.

## Tecnologias
- HTML, CSS e JavaScript puro (ES Modules)
- [pdf-lib](https://pdf-lib.js.org/) (mesclagem, rotação, numeração e geração do PDF)
- [PDF.js](https://mozilla.github.io/pdf.js/) (miniaturas e prévia visual das páginas)
- [Electron](https://www.electronjs.org/) + `electron-builder` (empacotamento `.exe`)

## Tema e uso offline

O seletor **Tema** oferece as opções Claro, Escuro e Automático. A escolha
é salva localmente. No modo Automático, a interface acompanha a preferência
do sistema.

A fonte Plus Jakarta Sans e os recursos de prévia do PDF.js estão incluídos
em `vendor/`. A licença da fonte está em `vendor/fonts/OFL.txt` e os avisos
dos recursos do PDF.js acompanham seus respectivos diretórios. A verificação
de atualizações no GitHub precisa de conexão com a internet.

## Organização e preferências

- Use **Organizar páginas** para mover páginas entre arquivos, girar ou remover páginas. Os botões também permitem reordenar pelo teclado.
- **Desfazer** e **Refazer** restauram alterações na fila e na organização. Os atalhos são `Ctrl+Z` e `Ctrl+Y` ou `Ctrl+Shift+Z`.
- Alterar a fila de arquivos após aplicar a organização remove a organização visual. Use **Desfazer** para recuperá-la.
- Para o índice, separadores e frente e verso, cada sequência contínua do mesmo arquivo e rotação é tratada como um documento.
- **Cancelar processamento** interrompe a geração nos pontos de verificação. Uma operação individual do PDF pode levar algum tempo para terminar.
- As predefinições de saída podem ser salvas e excluídas. As personalizadas ficam no armazenamento local do navegador ou na pasta de dados do aplicativo desktop.

## Desenvolvimento

Execute os testes automatizados com `npm test`. Eles cobrem intervalos,
planejamento de páginas, mesclagem, cancelamento, histórico, predefinições
e carregamento de prévias.

Os módulos em `src/` separam a interface da fila, a mesclagem, o cálculo de
páginas, a organização e as prévias. A prévia visual renderiza páginas
próximas à área visível conforme a rolagem e libera os canvases fora dessa área.
