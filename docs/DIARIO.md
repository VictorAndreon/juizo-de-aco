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
