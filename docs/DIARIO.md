# Diário

## F0 Fundação
- Projeto Vite + TypeScript strict (TS 7), three r187 (`three/webgpu`, TSL), Jolt 1.1.2 (WASM), vitest.
- `src/sim/`: passo fixo de 60 Hz, `Sim` com seed, `PhysicsWorld` (camadas, filtro de grupo por cavaleiro, raycast),
  `InputFrame` com bitmask de botões, matemática própria (V3/Q4), PRNG sfc32, ruído (gradiente, fbm, Worley).
- Render: `WebGPURenderer` (WebGPU ou WebGL2), pipeline TSL por preset (GTAO, SSR, TRAA, bloom, motion blur, DOF, LUT,
  vinheta, grão, FXAA), CSM nas cascatas, céu com nuvens, névoa, tochas com luz real só nas N mais próximas.
- Presets Baixo→Ultra, autoajuste na 1ª execução (mede 10 s, sobe se sobrar), resolução dinâmica, F3.
- Scripts: `shots`, `bench`, `video`, `assets`, `assets:fetch`, gerador de texturas.
- Testes: sim sem three.js; Jolt carrega no Node; mesmo seed → mesmo estado.
- Bench nuvem (SwiftShader, 1280×720): Baixo ~85 ms/quadro — só referência de regressão.

## F1 Cavaleiro
- `Knight` (`src/sim/knight/knight.ts`): cápsula CharacterVirtual (pés na origem, sobe degrau de 38 cm, gruda no chão),
  ragdoll ativo de 17 corpos, pose fantasma do `animator` (passada com fases de apoio/balanço, IK de pernas e braços a
  partir da pose da espada no referencial do peito, cambalhota, levantar de costas/de bruços, rastejar).
  Estados: em pé, cambalhota, caído, levantando, rastejando, morto. Vigor, equilíbrio, sangramento, peso da armadura.
- Equipamento por peça (`data/armor.json`, `data/weapons.json`, `data/loadouts.json`): 5 cargas de teste
  (gibão, malha, duelista, placa completa, bruto com montante). Massa da armadura entra por osso no ragdoll.
- Visual procedural: elmos (capelo, chapéu de ferro, bacinete de focinho, armete), loriga com tabardo, brigantina
  rebitada, couraça/gótica com fraldão e escarcelas, espaldares, cotoveleiras, joelheiras, grevas, manoplas; espadas
  por tipo (lâmina losangular, guarda, cabo de couro, pomo). Skinning rígido, 1 draw por material.
- Jogador: WASD + mouse (pointer lock), Shift corre, Espaço rola, Tab/botão do meio trava alvo. Câmera no ombro.
- Testes (`tests/cavaleiro.test.ts`): parado 10 s (5 cargas, erro máx < 12 cm, cabeça 1,40–1,65 m); cambalhota termina
  em pé (5 cargas × 4 direções); cai de frente e de costas e levanta; anda e corre sem tropeçar.
- Custo da sim: ~0,27 ms por cavaleiro por passo (Node, 1 núcleo). 16 cavaleiros ≈ 4,5 ms/passo → LOD de física na F6.
- Prints: `shots/lineup-*.jpg` (as 5 cargas), `shots/sandbox-*.jpg`. Vídeo de conferência: `videos/f1demo` (local).
- Bench nuvem: a cena `bench` agora tem 16 cavaleiros com ragdoll (antes só caixas) → nova linha de base, não regressão.
  Baixo 167 ms p50 em SwiftShader (CPU); 277 mil triângulos, 316 draw calls com sombra. A medir no PC do dono.

## F2 Combate
- `src/sim/combat/`: `damage.ts` (função pura de dano), `moves.ts` (7 cortes por chaves armado→impacto→fim, estocada,
  guardas, mordschlag), `combat.ts` (máquina de estados por cavaleiro: armado/golpe/recuo, carga segurando o botão,
  combo no recuo, finta, empunhaduras, chute, guarda pela ameaça, parry, hitstop), `hits.ts` (lâmina × corpo,
  lâmina × lâmina, chute; aplica dano, sangramento, peças, amassados, atordoamento, cambaleio, desarme, decepar, morte).
- Controles: botão esquerdo corta (altura pela inclinação da câmera, lado pelo A/D ou alternando; segurar carrega até
  ×1,45), R estoca, botão direito guarda (no tempo = parry), Q chuta, F troca a empunhadura.
- Arma solta no chão (desarme) é um corpo físico com a malha da espada. Mão decepada leva a espada junto.
- Boneco de treino (`src/sim/ai/dummy.ts`): `ai=idle|guard|attack|duel` na URL. O bot de verdade vem na F4.
- Testes: `tests/dano.test.ts` (12, tabela), `tests/combate.test.ts` (7: corte fere sem armadura e resvala na placa com
  faísca; estocada a 1,6 m; chute empurra; guarda segurada bloqueia ≥ 6 de 8 cortes; parry ≥ 3 de 4; montante fere
  perna sem armadura; determinismo com golpes).
- Prints: `shots/impact-*.jpg` (choque de lâminas com faíscas), `shots/impact-gambeson-*.jpg` (corte no gibão, sangue).
  Vídeo de conferência: `videos/f2side` (cortes, estocada, chute, mordschlag contra o boneco).
- Corrigido: quadro preto a cada ~2 s com resolução dinâmica (aparecia também no vídeo da F1).
- Para a F3/F4: gore de verdade (cotos, poças, decalques), execuções; IA de duelo; afinar distâncias de guarda
  (a 1,6 m as lâminas de repouso se tocam).

## F3 Brutalidade
- `src/sim/combat/execution.ts`: execuções (E perto de inimigo caído, rastejando ou atordoado): adaga no visor/axila ou
  decapitação com o montante; coreografia no referencial de yaw (`anim.swordInYaw`), agachamento e inclinação.
- `Knight`: `execBy` (vítima presa), gemidos e respiração ofegante, `die(..., voz)`. Boneco executa quem está no chão.
- `src/render/gore.ts`: gotas instanciadas que viram decalques no chão e nas paredes, névoa, jato pulsante nos cotos
  (1,25 Hz, enfraquece; para ~1,6 s depois da morte), pescoço jorrando, gotejamento das feridas, poças, chuva lavando,
  respingo na tela. `fx.ts` ficou só com faíscas e clarão.
- `src/render/knight/view.ts`: cotos (carne + osso) nos dois lados de cada corte. `src/render/cinecam.ts`: câmera da execução.
- `src/audio/`: `dsp.ts` (biquad, modos amortecidos, WAV), `voice.ts` (9 categorias × 4 atores), `sfx.ts` (25 sons:
  aço/aço, parry, resvalo, amassado, carne, estocada, osso, malha, decapitação, zunido, passos em lama/pedra/madeira,
  queda, chute, cambalhota, arma caindo, fogo, chuva, vento, trovão, corvo, sino), `engine.ts` (HRTF, reverb por área,
  abafamento do elmo, prioridade de vozes, zumbido, ambiente, samples do manifest).
- Testes: `tests/brutalidade.test.ts` (adaga no visor < 2 s e volta à espada; montante decapita; atordoado em pé pela axila
  e alerta não; sem perna rasteja, geme e sangra até morrer) e `tests/audio.test.ts` (todos os sons finitos, audíveis,
  sem clipar; tomadas diferem). 32 testes verdes.
- Prints: `shots/gore-*`, `shots/exec-*` (adaga no visor), `shots/exec-decap-*` (montante). Vídeo: `videos/f3` (local).
- Bench nuvem sem regressão: Baixo p50 166,7 ms (antes 166,6), Médio 233 ms.
- Para depois: ligar `gore.rain`/`audio.rain` ao clima (F4); animação de rastejar ainda simples; DOF só no Ultra;
  vozes sintetizadas são placeholder — com os gritos do freesound fica muito melhor.

## F4 Duelo 1x1 (v0.1-duelo)
- `src/sim/ai/duelist.ts`: bot de duelo (`DuelBot`) dirigido por `InputFrame` como o jogador. Percebe o adversário com
  atraso (anel de fotos), estima o valor de cada técnica pela armadura da região e pelas frestas, alterna observar e
  pressionar, apara no tempo, bloqueia, recua, rola, finta, chuta, pune o golpe que errou, enfaixa longe do inimigo e
  executa quem cai. Quatro dificuldades (Escudeiro, Cavaleiro, Campeão, Carrasco) mudam reação e erro.
- `src/sim/world/arenas.ts`: `courtyardWorld()` (pátio do castelo). `src/sim/world/weather.ts`: noite, chuva, vento e
  raios na sim (seed). Combate: enfaixar (B), fenda do visor só para ponta, crítico da garganta 58, acertos do passo
  aplicados juntos, mordschlag refeito, estocada centrada, guarda de estocada na linha central, feridas por região
  (`knight.wounds`) para o HUD.
- `src/game/match.ts`: partida (sim + quem dirige cada cavaleiro + estatísticas + resultado). `src/main.ts` reescrito:
  menu (padrão sem parâmetros), duelo, campo de treino, bench, prints e demos; cada partida cria e descarta as vistas.
- `src/ui/menu.ts` (Duelo: armadura, adversário, dificuldade; Campo de treino; Opções: gráficos, volume, sensibilidade,
  inverter Y; Controles), `src/ui/hud.ts` (silhueta por região, vida, vigor, sangramento, bandagens, arma, adversário,
  marcador da trava, indicador de altura do golpe, avisos, fim com revanche, pausa), `src/ui/style.css`, fontes OFL.
- Render: `rain.ts` (chuva e respingos na GPU), `fire.ts` (fogo na GPU), luz falsa das tochas sem luz real, braseiros,
  tochas com suporte, ameias, janelas acesas, estandartes, porta da menagem; câmera travada que enquadra os dois;
  raios (clarão duplo) e trovão atrasado; molhado ligado à chuva; efeitos transparentes sem escrever nos alvos extras.
- `scripts/duelos.ts` (`npm run duelos -- --n=100`): duelos bot×bot em paralelo (worker threads), resumo e JSON.
- Testes: `tests/duelos.test.ts` (100 duelos: sem NaN, média 20–90 s, vitórias dos dois lados, frestas e aparos),
  `tests/ia.test.ts` (dificuldade ordena, estoca contra placa e corta contra gibão, Carrasco apara mais).
- Prints novos: `duelo-*` (HUD, golpe no visor), `castelo-*`, `castelo-raio-*`, `menu-*`, `menu-duelo-*`.
- 100 duelos (`npm run duelos -- --n=100`): média 34,1 s, A 55 × B 44 (1 sem vencedor), 0 NaN; causas: sangramento 48,
  estocada no tronco 13, execução 9, estocada na cabeça 9, garganta 6, virilha 5, corte na cabeça 4, decapitação 2.
- Bench nuvem (SwiftShader, só regressão): sandbox Baixo p50 166,7 ms (igual), Médio 250 (+7%, p95 +6%), Alto 400,
  Ultra 933. Pátio (`--map=courtyard`, nova linha de base): Baixo 200 ms, Ultra 1050 ms. No PC: `npm run bench --
  --headed --map=courtyard`.
- 36 testes verdes. Console sem erros em todos os prints.
- Para depois: luz falsa das tochas no Baixo ainda parece mancha; vozes e passos do bot no menu poderiam ser mais
  baixos; animação de enfaixar é só pose.

## F5 Mundo
- `src/render/terrain.ts`: terreno do vale em chunks de 32 células com 4 LODs, saias, streaming (3 chunks/quadro) e
  descarte do LOD fino distante; material TSL com splat por altura (lama, grama morta, pedra, cinza), variação macro,
  molhado e poças; `heightTexture` para a grama.
- `src/render/vegetation.ts`: pinheiro, abeto e árvore morta procedurais (perto/longe), instanciados com corte por
  frustum/distância e balanço do vento; grama morta posicionada na GPU perto da câmera (densidade pelo splat).
- `src/render/water.ts`: rio (fita escura, normal animada, chuva). `fx.ts`: respingo ao pisar na água.
- `src/render/worldview.ts` reescrito: estáticos fundidos por material/tom/sombra/célula de 128 m e cortados pela
  distância; formas por tag (cerca, barril, carroça, casa de enxaimel, telhado, caibros carbonizados, forca,
  campanário); ameias, tochas e janelas orientadas pela parede (`facing`).
- `src/render/fire.ts`: fogo das casas pelo tamanho da luz, `Smoke` (fumaça na GPU). Ambiente `dusk-night` no
  `SimWeather` (progresso 0..1: entardecer → noite com chuva/raios; a zona da F6 dirige pelo `setProgress`).
- `src/sim/world/surface.ts`: superfície sob o pé (estático, água, splat) → passos e som por superfície (`stepWater`).
  `src/audio/engine.ts`: reverb pela menor área que contém o ouvinte.
- Jolt: heightfield com blocos de 2 células (erro < 5 cm). `src/game/match.ts`: `map=valley`, modo `explore`,
  bench no vale (16 cavaleiros na praça da vila). `src/main.ts`: `scene=vale` (câmera livre WASD), caminho de câmera
  do bench (vila → campos → floresta → castelo), névoa e mapa de ambiente seguindo o clima, `wx=0..1` na URL fixa o
  progresso do clima.
- Testes: `tests/mundo.test.ts` (vale determinístico pela seed; chão do Jolt = `heightAt` < 5 cm; cavaleiro de placa
  anda e rola no declive sem afundar; 16 spawns em chão válido; superfície água/pedra/madeira). 41 testes verdes.
- Prints novos: `vale-*` (visão geral), `vila-chamas-*`, `floresta-*`, `castelo-ruinas-*`.
