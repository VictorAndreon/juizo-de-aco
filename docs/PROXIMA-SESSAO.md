# Próxima sessão: terminar o agarrão e seguir a lista do dono

Ponto de partida de uma sessão nova. Leia inteiro antes de mexer em código.

## Onde estamos
- F0–F6 prontas (`ef10cfc` F6 battle royale; o jogo é publicado no GitHub Pages a partir de `claude/clever-davinci-nlvxls`).
- Depois da F6 o dono pediu, nesta ordem: **parry que se sente → agarrar e derrubar → treino guiado → replay da morte →
  torneio → batalha em times → online com amigos (F7)**.
- **Parry que se sente: pronto** (`1ee91ce`, também em `claude/clever-davinci-nlvxls`, então está no Pages).
- **Agarrão: em andamento** (`72f0146` + este commit de docs, só em `claude/dreamy-archimedes-qe8s5w`). O que já existe
  está em `docs/DIARIO.md` ("Agarrão (em andamento)") e as regras em `docs/DECISOES.md` ("Agarrão").
- Leia: `CLAUDE.md`, `docs/DESIGN.md`, `docs/DECISOES.md`, `docs/DIARIO.md`, `README.md`.

## Agarrão: o que falta
1. **Teste vermelho:** `tests/ia.test.ts` › "o carrasco faz parry de cortes repetidos; o escudeiro bem menos" dá 1
   aparo (esperado > 2). Estava verde antes do agarrão. Suspeita (não confirmada): no teste os dois começam a 1,65 m e o
   bot Carrasco agora escolhe `agarrar` (técnica nova em `TECHS`, `src/sim/ai/duelist.ts`) ou recua do agarrão em vez
   de aparar. Investigar com um script em Node antes de mexer no teste; o teste mede o parry do bot, não deve mudar de
   sentido.
2. `npx tsc --noEmit` e `npm test` verdes (52 testes; os 5 de `tests/agarrar.test.ts` já passam).
3. Conferir no browser (`npm run dev`, duelo): mão esquerda no colarinho, os dois travados sem tremer, painel do HUD
   (técnicas + chance, barra de luta), anel tracejado do agarrão vindo, derrubada caindo para o lado certo.
4. Prints novos em `scripts/shots.ts` (ex. `agarrao`: duelo com piloto automático que agarra e congela segurando; e o
   instante da derrubada), Baixo e Ultra, console sem erros. Ver como `aviso`/`aparo` fazem em `src/main.ts`.
5. Docs: tirar o "(em andamento)" do DIARIO/DECISOES com os números finais; README já tem a tecla C.
6. Commit "Agarrão: …" e push nos dois branches (`claude/dreamy-archimedes-qe8s5w` e `claude/clever-davinci-nlvxls`,
   que publica o Pages). Medir `npm run duelos -- --n=100` (meta: média 20–90 s, os dois lados vencendo, NaN 0).

## Depois do agarrão (planos combinados com o dono)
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
