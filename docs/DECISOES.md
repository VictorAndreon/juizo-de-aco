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

## F1
- **Ragdoll ativo híbrido.** Motores de posição nas juntas (alvo = rotação local da pose fantasma), mola de velocidade na
  pelve até o alvo, compensação de gravidade proporcional à força (`1 − 0,85·força`) e uma "mão de deus" fraca em todos
  os ossos (12 % em pé, 55 % na cambalhota, ~35 % ao levantar). Sem ela a pelve sozinha não consegue girar o corpo todo
  (o solver divide o momento com os 16 outros corpos) e o cavaleiro inclina 13° e não volta.
- **Pernas em pé não colidem com o chão** (camada `L_LIMB`): o chão é da cápsula CharacterVirtual; pés animados por IK.
  Pés físicos arrastando no chão derrubavam o cavaleiro ao andar. Caído/levantando (2ª metade) as pernas voltam a colidir.
- **Jolt:** no SwingTwist, `NormalHalfConeAngle` limita a rotação em torno do eixo do plano (o contrário do nome). Corpos
  do ragdoll nunca dormem (dormir e acordar dava solavanco de 14 cm).
- **Atrito do ragdoll 0,08 durante a cambalhota** (bola de 0,5 m girando 2π em ~2 m precisa escorregar) e 0,9 ao levantar.
- **Cambalhota:** direção pela entrada relativa à câmera; sem entrada, para trás (recuo defensivo). Duração 0,72+0,3·peso,
  distância 2,7−0,6·peso, invulnerável ~0,24−0,1·peso s logo após começar, custo 16+14·peso de vigor.
- **Visual procedural por peça** (não há modelo do dono ainda): tornos com seção elíptica, quilha e faixa angular, juntados
  por material numa malha com skinning rígido (1 draw call por material por cavaleiro: aço, malha, pano, couro, pele…).
  Placas são rígidas por osso (como na vida real); pano/saia misturam pelve↔coxa.
- **Cores heráldicas** por cavaleiro (tabardo na loriga, pano da brigantina, faixa na cintura da couraça) para ler quem é
  quem de longe no BR.
- **Câmera:** ombro direito, 2,5 m, trava de alvo no Tab ou botão do meio; colide com o cenário (não com cavaleiros).
