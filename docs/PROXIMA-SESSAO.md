# Próxima sessão: seguir a lista do dono

Ponto de partida de uma sessão nova. Leia inteiro antes de mexer em código.

## Onde estamos
- F0–F6 prontas (`ef10cfc` F6 battle royale; o jogo é publicado no GitHub Pages a partir de `claude/clever-davinci-nlvxls`).
- Depois da F6 o dono pediu, nesta ordem: **parry que se sente → agarrar e derrubar → treino guiado → replay da morte →
  torneio → batalha em times → online com amigos (F7)**.
- **Parry que se sente: pronto** (`1ee91ce`, também em `claude/clever-davinci-nlvxls`, então está no Pages).
- **Agarrão: pronto** (também em `claude/clever-davinci-nlvxls`). Regras em `docs/DECISOES.md` ("Agarrão"), números
  em `docs/DIARIO.md`. Falta só tirar os prints `agarrao` e `derrubada` e conferir no browser (`npm run shots -- agarrao`
  no PC): a sessão que fechou o agarrão não tinha Chromium na nuvem.
- Leia: `CLAUDE.md`, `docs/DESIGN.md`, `docs/DECISOES.md`, `docs/DIARIO.md`, `README.md`.

## Próximos (planos combinados com o dono, nesta ordem)
- **Treino guiado:** lições curtas no pátio contra um boneco/bot roteirizado, cada uma com objetivo e checagem pelos
  eventos da sim: guarda, parry (e perfeito), resposta, estocada na fresta, chute, mordschlag, agarrar, execução.
- **Replay da morte:** o render guarda um anel com as poses dos últimos segundos (corpo, espada, câmera); ao morrer,
  mostra em câmera lenta de outro ângulo. Só leitura do estado da sim (regra de arquitetura).
- **Torneio:** escada de campeões com nome, armadura e estilo próprios (dificuldade e `style` do `DuelBot`), chefe final.
- **Batalha em times:** 4×4 a 8×8, cores de time. `Knight.team` já existe (-1 = todos contra todos; `grabTarget` já
  ignora aliados). Falta: aliados fora de `trackThreat`, `HitSystem`, IA de BR/duelo e mira; HUD e resultado por time.
- **Online (F7):** servidor Node autoritativo com a mesma sim, WebSocket, predição do próprio cavaleiro e interpolação
  dos outros, salas por código, bots completando as vagas, testes com clientes headless e atraso simulado.
- Para cada item: testes verdes, prints, DECISOES/DIARIO/README, commit e push nos dois branches.

## Regras de trabalho
- Fale com o dono em português, respostas curtas.
- Branches: desenvolvimento em `claude/dreamy-archimedes-qe8s5w`; `claude/clever-davinci-nlvxls` publica o Pages (o
  dono deu permissão para push nele). Sem PR. Nada sobrevive sem push.
- Commits em português no estilo dos anteriores. Nenhum identificador de modelo em commits ou código.
- Privacidade: nenhum dado do dono (nome, e-mail) em requisições externas.

## Armadilhas já conhecidas
- Node 22 roda TS por "strip": sem `enum`, sem parameter properties, imports com `.ts`.
- Cada `Sim` aloca memória WASM do Jolt: testes e scripts chamam `sim.dispose()`. Objetos criados com `new J.X` → `J.destroy`.
- `src/sim/` não pode usar `Math.random`, three.js nem DOM (há teste). Tudo pela seed (`Rng`, `noise.ts`).
- Ordem do passo: `preStep` de cada cavaleiro (combate → cápsula → fantasma → ragdoll) → física → `postStep` → acertos →
  BR → LOD. A técnica do agarrão resolve dentro do `preStep` de quem segura; o LOD cria o ragdoll de quem caiu no fim
  do passo (por isso `Knight.thrown` guarda o impulso até lá).
- Render em TSL com MRT: material transparente/efeito usa `mrtNode = effectOutputs()` (`src/render/gfx.ts`).
- Na nuvem: WebGL2/SwiftShader. `npm run shots -- <nome> --presets=baixo` roda um print só; olhe as imagens.
- `npm test` leva ~35 s; `npm run duelos -- --n=100` ~25 s.
