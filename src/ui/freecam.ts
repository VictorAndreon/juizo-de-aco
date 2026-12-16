// Câmera livre: a câmera gira solta com o mouse e o cavaleiro vira para onde anda (WASD relativo à câmera).
// Na hora de lutar (golpe, chute, agarrão, guarda) ele vira para onde a câmera olha e anda de lado, como no modo
// clássico. Só traduz a entrada do jogador para o InputFrame de sempre: a sim não muda (rede e replay iguais).
import { BTN, type InputFrame } from '../sim/input.ts';
import { wrapAngle } from '../sim/math.ts';

const DT = 1 / 60;
/** Botões que viram o cavaleiro para a câmera. */
const AIM = BTN.ATTACK | BTN.THRUST | BTN.KICK | BTN.GRAB;
/** depois de um golpe, segue encarando a câmera por este tempo (s) */
const AIM_HOLD = 0.7;
/** o golpe espera o cavaleiro virar até este erro (rad) ou este tempo (s) */
const FACE_OK = 0.55, FACE_WAIT = 0.35;
/** recuo com corte: espera o rolamento acabar no máximo este tempo (s) */
const BACK_WAIT = 1.0;

/** O que a câmera livre precisa saber do cavaleiro do jogador. */
export interface FreeKnight { yaw: number; state: string; busy: boolean }

export class FreeControl {
  private prev = 0;
  private aimT = 0;
  private pend = 0;
  private pendT = 0;
  /** recuo com corte (S + esquerdo): 0 parado, 1 rolando para trás, depois solta o corte */
  private back = 0;
  private backT = 0;
  private sawRoll = false;

  reset() { this.prev = 0; this.aimT = 0; this.pend = 0; this.back = 0; }

  /** true enquanto encara a câmera (luta); false andando solto. */
  get fighting() { return this.aimT > 0 || this.back > 0; }

  /**
   * f chega com moveX/moveZ do teclado (relativos à câmera), yaw = yaw da câmera e os botões crus.
   * Sai com o yaw do corpo, o movimento no referencial dele e os botões (golpes podem esperar o giro).
   */
  apply(f: InputFrame, me: FreeKnight | null) {
    const cam = f.yaw;
    const raw = f.buttons;
    const pressed = raw & ~this.prev;
    this.prev = raw;
    if (!me) return;
    const mx = f.moveX, mz = f.moveZ;

    // S + esquerdo: rola para trás e corta saindo do rolamento
    if (this.back === 0 && pressed & BTN.ATTACK && mz < -0.5 && Math.abs(mx) < 0.5 && me.state === 'stand' && !me.busy) {
      this.back = 1; this.backT = 0; this.sawRoll = false;
      f.yaw = cam; f.moveX = 0; f.moveZ = -1;
      f.buttons = (raw & ~AIM) | BTN.ROLL;
      this.aimT = AIM_HOLD;
      return;
    }
    if (this.back > 0) {
      this.backT += DT;
      if (me.state === 'roll') this.sawRoll = true;
      f.yaw = cam;
      f.buttons = raw & ~(AIM | BTN.ROLL);
      // rolou e voltou de pé (ou não rolou: sem fôlego): solta o corte
      if ((this.sawRoll && me.state === 'stand') || (!this.sawRoll && this.backT > 0.1) || this.backT > BACK_WAIT) {
        f.buttons |= BTN.ATTACK;
        this.back = 0;
        this.aimT = AIM_HOLD;
      }
      return;
    }

    if (pressed & AIM) this.aimT = AIM_HOLD;
    if (raw & (BTN.GUARD | AIM) || me.busy) this.aimT = Math.max(this.aimT, 0.15);

    if (this.aimT > 0) {
      // lutando: encara a câmera e anda de lado (como o modo clássico)
      this.aimT -= DT;
      f.yaw = cam;
      // golpe apertado de costas: espera virar (pouco), senão sairia para o lado errado
      const err = Math.abs(wrapAngle(cam - me.yaw));
      if (pressed & AIM && err > FACE_OK) { this.pend |= pressed & AIM; this.pendT = FACE_WAIT; }
      if (this.pend) {
        this.pendT -= DT;
        if (err <= FACE_OK || this.pendT <= 0) { f.buttons = raw | this.pend; this.pend = 0; }
        else f.buttons = raw & ~this.pend;
      }
      return;
    }

    // andando solto: o corpo vira para onde anda
    const cy = Math.cos(cam), sy = Math.sin(cam);
    const wx = sy * mz - cy * mx, wz = cy * mz + sy * mx;
    const mag = Math.min(1, Math.hypot(wx, wz));
    if (mag > 0.05) { f.yaw = Math.atan2(wx, wz); f.moveZ = mag; f.moveX = 0; }
    else { f.yaw = me.yaw; f.moveX = 0; f.moveZ = 0; }
  }
}
