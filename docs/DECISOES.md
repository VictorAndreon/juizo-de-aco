# Decisões de gosto e de engenharia

Registro das escolhas feitas sem consultar o dono (prompt: autonomia total). Mais recentes no fim.

## F0
- **Nuvem.** A sessão roda num container sem GPU: prints e bench usam WebGL2 + SwiftShader. O WebGPU do Chromium headless
  perde o device no SwiftShader, então a automação força `backend=webgl2`; o jogo tem fallback automático WebGPU→WebGL2.
- **Jolt `wasm-compat`** (WASM embutido em base64) em vez do `.wasm` separado: mesmo import no Node e no Vite, sem
  configurar caminho de arquivo. Custo: ~1,5 MB a mais no bundle, aceitável.
- **Texturas procedurais geradas no build** (`predev`/`prebuild`) em vez de baixadas: Poly Haven fora da allowlist.
  PNG próprio (encoder com zlib do Node), ORM empacotado como no glTF (R=AO, G=rugosidade, B=metal).
- **Grading:** LUT 3D procedural (sombras azul-esverdeadas, altas âmbar, saturação 62% exceto laranjas do fogo, curva S).
  FXAA roda antes do LUT (a ordem inversa dá tela preta no WebGL2).
- **Tone mapping AgX** (segura melhor o fogo estourado que o ACES, sem puxar para o laranja).
- **Presets:** Baixo/Médio usam WebGL2 por padrão (Ubuntu sem WebGPU); Alto/Ultra pedem WebGPU se existir.
- **Convenção do esqueleto:** Y para cima, cavaleiro olha para +Z, lado direito em −X; repouso com todos os ossos em
  identidade (braços caídos). Facilita autoria procedural de poses e o mapeamento osso → região de dano.
