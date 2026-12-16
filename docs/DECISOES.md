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

## F2
- **Dano pela velocidade real da lâmina.** 8 pontos no gume + guarda + pomo, varridos do passo anterior ao atual contra
  as cápsulas de carne da vítima, infladas pela espessura da armadura (placa 3,5 cm, malha 2,2 cm, gibão 1,6 cm). A
  velocidade é a do ponto relativa ao osso atingido; se a física já freou a lâmina no contato, vale a do passo anterior.
  A espada é parte do corpo físico da mão: ela bate, resvala e trava de verdade (inclusive na lâmina do outro).
- **Tabela de dano em `data/damage.json`** (testada em `tests/dano.test.ts`): E = (v/vRef)^expo, por tipo (corte,
  estocada, contusão, chute), arma, afiação, carga, região e camada. Placa resvala corte (faísca, amassado, quase sem
  dano); a morte em armadura vem pela fresta (visor, axila, virilha, dobra do cotovelo, atrás do joelho), pelo
  mordschlag na cabeça (atordoa e zumbe) ou depois que a peça quebra (integridade por região; a peça some do corpo).
- **Velocidades calibradas pelo real:** corte de espada longa ~15–20 m/s na ponta, montante ~13–15 (mais pesado),
  estocada 5–8 m/s. Golpe dura ~0,36 s/velocidade da arma; armado 0,34 s (0,22 em combo).
- **Gume:** no golpe intencional o pulso corrige o gume (alinhamento mínimo 0,85). A trajetória física desvia um pouco
  do fantasma no pico e, sem isso, metade dos cortes saía de chapa. Acertos acidentais (lâmina parada, recuo) podem
  pegar de chapa e viram pancada fraca.
- **Guarda que lê a ameaça.** Segurando o botão direito, depois de 0,1 s de reação a guarda vai para a altura e o lado do
  golpe que vem (alto vertical = lâmina atravessada acima da testa; diagonal alto = lâmina em pé no ombro ameaçado;
  meio = lâmina em pé no quadril do lado; baixo = ponta para baixo e para fora). Guarda segurada bloqueia ~7 de 8 cortes
  num teste com todas as alturas e lados; bloqueio custa vigor proporcional ao impulso e sem vigor a guarda quebra.
- **Parry = apertar a guarda nos 0,25 s antes do impacto.** O atacante fica aberto 0,75 s e o defensor ganha 0,7 s de
  contra-ataque 20 % mais rápido. Guarda atrasada (~0,17 s) do lado errado não chega a tempo — de propósito.
- **Guarda de repouso fora da linha** (ponta para a frente e para baixo, à direita): sem segurar o botão direito o corpo
  fica aberto. Com a ponta na linha central as estocadas eram desviadas sozinhas e ninguém acertava ninguém.
- **Chute (Q) quebra a guarda** (0,7 s sem guarda, equilíbrio ×1,5) e empurra; é a resposta a quem só defende.
- **Finta:** guarda durante o armado cancela o golpe (custa 5 de vigor).
- **Empunhaduras (F):** normal → meia-espada (só armas de duas mãos; estocada precisa, ×1,3 em fresta) → mordschlag
  (segura pela lâmina; a cruz e o pomo viram martelo ×1,35, atordoam através do elmo). A forma física da espada na mão
  é trocada (invertida no mordschlag) e o render gira a malha igual.
- **Hitstop:** o golpe do atacante congela 35–140 ms no impacto (na sim, por cavaleiro). Offline, impactos do jogador
  fazem câmera lenta curtíssima (0,05 s a 30 %; pesados 0,13 s a 12 %; parry 0,12 s a 18 %) e tremor de câmera.
- **Faíscas** como riscos aditivos em HDR (o bloom pega) + um clarão de luz pontual que vive ~90 ms. **Sangue** como
  gotas instanciadas esticadas pela velocidade (1 draw call). Amassados afundam a malha da placa no ponto do golpe
  (normal inclinada para o centro); arranhões clareiam o aço; sangue escurece e avermelha os vértices.
- **Resolução dinâmica não pisca mais:** trocar a escala limpava o canvas depois do desenho (quadro preto a cada 2 s
  quando o FPS caía). Agora o redimensionamento acontece logo antes do próximo desenho.
