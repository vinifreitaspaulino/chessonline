/**
 * Minigame #6: Pedra, Papel e Tesoura — Melhor de 3 (First to 2 points)
 * Simultaneous hidden pick + dramatic reveal. Works over P2P and Solo vs Bot.
 */

import { BaseMinigame } from './baseMinigame.js';

const CHOICES = [
  { id: 'rock', icon: '🪨', label: 'PEDRA' },
  { id: 'paper', icon: '📄', label: 'PAPEL' },
  { id: 'scissors', icon: '✂️', label: 'TESOURA' },
];

function judgeRound(wPick, bPick) {
  if (wPick === bPick) return 'draw';
  if (
    (wPick === 'rock' && bPick === 'scissors') ||
    (wPick === 'paper' && bPick === 'rock') ||
    (wPick === 'scissors' && bPick === 'paper')
  ) {
    return 'w';
  }
  return 'b';
}

export class RpsDuelMinigame extends BaseMinigame {
  constructor(context) {
    super(context);
    this.localColor = context.localColor;
    this.remoteColor = context.localColor === 'w' ? 'b' : 'w';

    this.score = { w: 0, b: 0 };
    this.round = 1;
    this.picks = { w: null, b: null };
    this.revealing = false;

    this.rootEl = null;
    this.statusEl = null;
    this.arenaEl = null;
    this.choiceBtns = [];
    this._nextTimer = null;
    this.cursorIdx = 0;
  }

  init() {
    const { hud, containerEl } = this.ctx;
    hud.setMode('rps_duel');
    this._syncHud();

    const root = document.createElement('div');
    root.className = 'tabletop-stage';

    const card = document.createElement('div');
    card.className = 'tabletop-card rps-card';

    const status = document.createElement('div');
    status.className = 'tabletop-status';
    this.statusEl = status;

    const arena = document.createElement('div');
    arena.className = 'rps-reveal-row';
    this.arenaEl = arena;

    const btnsRow = document.createElement('div');
    btnsRow.className = 'rps-choices';

    for (const c of CHOICES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rps-btn';
      btn.dataset.choice = c.id;
      btn.innerHTML = `<span class="rps-emoji">${c.icon}</span><strong>${c.label}</strong>`;
      btn.addEventListener('click', () => this._pickLocal(c.id));
      btnsRow.appendChild(btn);
      this.choiceBtns.push(btn);
    }

    card.append(status, arena, btnsRow);
    root.appendChild(card);
    containerEl.appendChild(root);
    this.rootEl = root;

    this._render();
  }

  update(_dt, input, _remoteState, { locked }) {
    this._locked = Boolean(locked);
    if (!input?.gpConnected || this.finished || this.choiceBtns.length !== 3) return;

    if (input.navX !== 0) {
      this.cursorIdx = (this.cursorIdx + input.navX + 3) % 3;
      this.ctx.audio.playRouletteTick();
    }
    for (let i = 0; i < 3; i++) {
      this.choiceBtns[i].classList.toggle('gp-focus', i === this.cursorIdx);
    }

    if (!locked && !this.revealing) {
      if (input.gpConfirmJustPressed) {
        this._pickLocal(CHOICES[this.cursorIdx].id);
      } else if (input.gpJustPressedX) {
        this.cursorIdx = 0;
        this._pickLocal('rock');
      } else if (input.gpJustPressedY) {
        this.cursorIdx = 1;
        this._pickLocal('paper');
      } else if (input.gpJustPressedB) {
        this.cursorIdx = 2;
        this._pickLocal('scissors');
      }
    }
  }

  _pickLocal(choiceId) {
    if (this._locked || this.finished || this.revealing) return;
    if (this.picks[this.localColor]) return;

    this.picks[this.localColor] = choiceId;
    this.ctx.audio.playMove();
    this.ctx.sendEvent({
      type: 'RPS_PICK',
      round: this.round,
      color: this.localColor,
      pick: choiceId,
    });

    if (this.ctx.isBotMode) {
      const botChoice = CHOICES[Math.floor(Math.random() * CHOICES.length)].id;
      this.picks.b = botChoice;
    }

    this._render();
    this._maybeResolveRound();
  }

  onNetworkEvent(event) {
    if (!event || typeof event !== 'object' || this.finished) return;
    if (event.type === 'RPS_PICK' && event.round === this.round) {
      if (event.color === this.remoteColor && !this.picks[this.remoteColor]) {
        this.picks[this.remoteColor] = event.pick;
        this._render();
        this._maybeResolveRound();
      }
    }
  }

  _maybeResolveRound() {
    if (!this.picks.w || !this.picks.b || this.revealing) return;
    this.revealing = true;

    const res = judgeRound(this.picks.w, this.picks.b);
    if (res === 'w') this.score.w += 1;
    else if (res === 'b') this.score.b += 1;

    this._syncHud();
    this._render(res);

    if (res === this.localColor) this.ctx.audio.playHit(true);
    else if (res !== 'draw') this.ctx.audio.playDamage();

    this._nextTimer = setTimeout(() => {
      if (this.finished) return;
      if (this.score.w >= 2 || this.score.b >= 2) {
        this.finished = true;
        const winner = this.score.w >= 2 ? 'w' : 'b';
        if (this.ctx.role === 'host') {
          this.ctx.onFinish(winner, 'eliminated');
        }
        return;
      }
      this.round += 1;
      this.picks = { w: null, b: null };
      this.revealing = false;
      this._render();
    }, 1150);
  }

  _syncHud() {
    const localPts = this.score[this.localColor];
    const remotePts = this.score[this.remoteColor];
    this.ctx.hud.updateMeters({
      localPct: (localPts / 2) * 100,
      localText: `${localPts}/2 pts`,
      remotePct: (remotePts / 2) * 100,
      remoteText: `${remotePts}/2 pts`,
    });
  }

  _render(roundResult = null) {
    const myPick = this.picks[this.localColor];
    const oppPick = this.picks[this.remoteColor];

    if (this.statusEl) {
      if (roundResult) {
        this.statusEl.textContent =
          roundResult === 'draw'
            ? 'EMPATE NA RODADA!'
            : roundResult === this.localColor
              ? 'PONTO SEU!'
              : 'PONTO DO OPONENTE!';
      } else if (myPick) {
        this.statusEl.textContent = 'ESCOLHA TRAVADA! AGUARDANDO OPONENTE...';
      } else {
        this.statusEl.textContent = `RODADA ${this.round} • ESCOLHA (MELHOR DE 3)`;
      }
    }

    const getIcon = (id) => CHOICES.find((c) => c.id === id)?.icon || '❓';
    if (this.arenaEl) {
      const leftIcon = myPick ? getIcon(myPick) : '❔';
      const rightIcon = this.revealing && oppPick ? getIcon(oppPick) : oppPick ? '🔒' : '❔';
      this.arenaEl.innerHTML = `<div class="rps-slot"><span>VOCÊ</span><strong>${leftIcon}</strong></div><span class="rps-vs">VS</span><div class="rps-slot"><span>OPONENTE</span><strong>${rightIcon}</strong></div>`;
    }

    for (const btn of this.choiceBtns) {
      btn.classList.toggle('selected', btn.dataset.choice === myPick);
      btn.disabled = Boolean(myPick || this.revealing || this.finished);
    }
  }

  getTimeoutWinner(attackerColor) {
    const defenderColor = attackerColor === 'w' ? 'b' : 'w';
    if (this.score.w > this.score.b) return 'w';
    if (this.score.b > this.score.w) return 'b';
    return defenderColor;
  }

  dispose() {
    clearTimeout(this._nextTimer);
    this._nextTimer = null;
    if (this.rootEl && this.rootEl.parentNode) {
      this.rootEl.parentNode.removeChild(this.rootEl);
    }
    this.rootEl = null;
    this.choiceBtns = [];
  }
}
