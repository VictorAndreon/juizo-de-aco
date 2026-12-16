# Juízo de Aço

Cavaleiros em armadura de placa, espada física, sangue, chuva. Jogo no browser, uso pessoal.

## Rodar
```bash
git clone https://github.com/dameness/juizo-de-aco.git
cd juizo-de-aco
git checkout claude/clever-davinci-nlvxls
npm install
npm run dev
```
Abra http://localhost:5173 (abre no menu). Atalhos por URL: `?scene=duel`, `?scene=br` (battle royale), `?scene=sandbox`, `?scene=vale` (câmera livre no vale: WASD, Shift, mouse), `?preset=baixo`, `?stats`, `?wx=0.8` (fixa o clima: 0 entardecer → 1 noite de chuva).

## Controles
| Tecla | Ação |
|---|---|
| W A S D / Shift | andar / correr |
| Espaço | cambalhota na direção |
| Botão esquerdo | cortar — a altura da câmera escolhe alto/meio/baixo/vertical, A/D o lado; segurar carrega |
| R | estocada — a altura da câmera mira rosto, garganta, peito ou virilha |
| Botão direito | guarda; apertar na hora do golpe = aparar |
| Q | chute (quebra a guarda) |
| F | empunhadura: normal → meia-espada → mordschlag |
| E | executar quem está no chão ou atordoado |
| B | enfaixar (estanca o sangue) |
| Tab / botão do meio | travar no adversário |
| E (battle royale) | revistar baú, armeiro, carroça, cadáver; pegar arma do chão |
| 1 / 2 / 3 · G | trocar entre as duas espadas e a adaga · largar a arma |
| Espaço (morto) | assistir outro cavaleiro |
| Esc | pausa · F3 desempenho |

## Ferramentas
- `npm test` · `npm run typecheck`
- `npm run duelos -- --n=100` — 100 duelos bot×bot em Node (resumo de causas de morte e vitórias)
- `npm run shots` — prints em `shots/` · `npm run bench -- --headed` — ms/quadro com a GPU do PC
- `npm run sons` — prévias dos sons em `sons/`

Especificação em `docs/DESIGN.md`, decisões em `docs/DECISOES.md`, diário em `docs/DIARIO.md`.
