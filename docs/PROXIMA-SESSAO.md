# Próxima sessão: continuar da F5 até a F8

Este arquivo é o ponto de partida de uma sessão nova. Leia inteiro antes de mexer em código.

## Onde estamos
- F0–F4 prontas. Último marco: **F4 Duelo 1x1** (`v0.1-duelo`). As tags `f0-fundacao` … `v0.1-duelo` ficaram só no
  container antigo (o proxy recusa push de tag). Recrie-as localmente pelos commits (`git log --oneline`) se precisar.
- F5 começou: há um commit "F5 (em andamento)" com o gerador do vale, ainda sem render nem cena.
- Leia nesta ordem: `CLAUDE.md`, `docs/DESIGN.md` (especificação completa, inclui fases e validação),
  `docs/DECISOES.md` (decisões de gosto já tomadas), `docs/DIARIO.md` (o que cada fase fez, números de bench/duelos e
  a lista "para depois"), `README.md`.

## Regras de trabalho
- Trabalhe sozinho até a última fase (F8), sem pedir confirmação. Decisão de gosto: a mais brutal, legível e satisfatória,
  registrada em `docs/DECISOES.md`. Único bloqueio aceito: asset que só o dono pode baixar (use placeholder).
- Fale comigo em português, respostas curtas.
- Branch: `claude/clever-davinci-nlvxls` de `dameness/juizo-de-aco` (você tem minha permissão para commitar e dar push
  nele, mesmo que o ambiente sugira outro). Commit + push ao fim de cada fase e em pontos intermediários: nada sobrevive
  sem push. Sem PR.
- Mensagens de commit no estilo dos anteriores (português, "F5: …"). Nenhum identificador de modelo em commits ou código.
- Privacidade: nenhum dado meu (nome, e-mail) em requisições externas.

## Armadilhas já conhecidas
- Node 22 roda TS por "strip": sem `enum`, sem parameter properties, imports com `.ts`.
- Cada `Sim` aloca memória WASM do Jolt: testes e scripts chamam `sim.dispose()`. Objetos criados com `new J.X` → `J.destroy`.
- `src/sim/` não pode usar `Math.random`, three.js nem DOM (há teste). Tudo pela seed (`Rng`, `noise.ts`).
- Render em TSL com MRT: material transparente/efeito usa `mrtNode = effectOutputs()` (`src/render/gfx.ts`), senão
  suja normal/velocidade (quadrados no GTAO) ou some no Baixo. Ver DECISOES F4.
- Na nuvem: WebGL2/SwiftShader. Print Baixo ~10 s, Ultra ~45–50 s cada; bench é só regressão (piora >10% = defeito).
  `npm run shots -- <nome> --presets=baixo` roda um print só. `npm run shots` falha se o console tiver erro. Olhe as imagens.
- `npm test` leva ~30 s (100 duelos). Mantenha verde antes de cada commit de fase.

## F5 Mundo — estado e plano
Já existe (commit "F5 (em andamento)"):
- `src/sim/world/terrain.ts`: `heightAt` (mesma triangulação do heightfield do Jolt, erro máx. 0,05 m), `slopeAt`.
- `src/sim/world/valley.ts`: `VALLEY` (1020 m, res 256, castelo (0,215), vila (205,−35), floresta (−235,30,r175),
  campos (130,−235), raio jogável 430), estradas, `riverZ`, `valleyTerrain(seed)` (altura + splat lama/grama/pedra/cinza),
  `valleyWorld(seed)`: ruínas do castelo (torre final 18 m, braseiros, tochas), 11 casas (55% queimando, luz `fire`),
  igreja, forca, carroças/barris/caixas, campos cercados, ~1000 árvores (pinheiro 0/1, morta 2), rio (`water`), áreas,
  16 spawns no anel r=385. Gera em ~0,3 s.
- `src/sim/physics/jolt.ts`: `addHeightfield`, `addStaticCylinder` (cache de shape). `src/sim/sim.ts` adiciona o terreno
  e os troncos. Um cavaleiro já anda no terreno sem problema (checado em Node).

Falta (faça nesta ordem, com prints a cada passo):
1. Cena/partida: `map: 'valley'` em `src/game/match.ts` (`worldFor`), `scene=vale` ou `map=valley` na URL, câmera livre
   para olhar (orbit) e o duelo/treino podendo usar o vale.
2. Terreno no render: malha em chunks (ex. 32×32 células) com LOD por distância e saias contra frestas, criada sob demanda
   (streaming) ao redor da câmera; material com splat das texturas geradas (`mud`, `grass_dead`, `rock`, `ash`,
   `public/assets/gen/`) e mistura por altura/inclinação; molhado e poças com a chuva.
3. Árvores instanciadas (pinheiro e morta; `ez-tree` do npm se valer a pena, senão procedural), LOD perto/longe
   (impostor ou malha simples), tronco casado com o cilindro da sim. Tufos de grama morta só perto da câmera.
4. Rio: fita de água ao longo de `riverZ`, escura e com chuva; respingos ao pisar (evento da sim).
5. `WorldView`: agrupar estáticos por material/área (poucos draw calls), formas novas por tag (`house`, `church`,
   `fence`, `gallows`, `platform`, `roof`/`charred`, `floor`), fumaça das casas em brasa (luz `fire`).
6. Clima ligado ao tempo de partida: entardecer cinzento → noite com chuva, raios e tochas (`SimWeather` já existe).
7. Áudio por área (`areas`: reverb de pedra no castelo, aberto nos campos, abafado na floresta).
8. Bench `--map=valley` (caminho de câmera passando pela vila, floresta e castelo, 16 cavaleiros) e prints novos:
   `vale` (visão geral), `vila-chamas`, `floresta`, `castelo-ruinas`, em Baixo e Ultra. Presets ajustados (distância de
   desenho, sombras, densidade de grama/árvores) para o Baixo caber em 16,7 ms no PC do dono.
9. Testes: terreno da sim = `heightAt`; vale determinístico pela seed; cavaleiro anda/rola no declive sem atravessar;
   spawns em chão válido. Depois: commit "F5: …", tag local `f5-mundo`, push, notas no DIARIO, resumo para mim.

## F6 Battle royale (`v0.2-br`), F7 Online (`v0.3-online`), F8 Polimento
Siga `docs/DESIGN.md` (seções Battle royale, Fases e Validação). Pontos que não podem faltar:
- F6: 16 cavaleiros no vale, saque (casas, carroças, armeiros, baús, cadáveres), espadas e qualidades, inventário
  (5 armaduras, 2 espadas + adaga, bandagens), muralha de fogo em etapas (dano fora, chão de cinza), IA de BR por
  utilidade usando `DuelBot` no combate, LOD de física sem pulo visível (até ~4 ragdolls completos), espectar quem te
  matou, tela de resultado e kill feed. Teste: BR headless com 16 bots termina com 1 vencedor em < 15 min de jogo.
- F7: servidor Node autoritativo com a mesma sim, WebSocket, predição do próprio cavaleiro e interpolação dos outros,
  salas por código, bots completando as vagas. Teste com clientes headless e atraso simulado.
- F8: sensação, variedade de animações/gritos/VFX, otimização, itens do "para depois" do DIARIO.

## Ao fim de cada fase, para mim
Resumo curto em português: o que já tem; como rodar (`git clone`, `git checkout claude/clever-davinci-nlvxls`,
`npm install && npm run dev`, http://localhost:5173); o que falta baixar; guia de teste (o que tentar, o que reportar:
FPS no Baixo com `npm run bench -- --headed --map=…`, golpes que pareceram errados).
