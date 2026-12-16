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
