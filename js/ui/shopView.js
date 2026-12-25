/**
 * Per-Piece Skin Shop Modal (Lobby-only; locked once in room/match).
 */

import {
  createPieceSvg,
  PIECE_NAMES,
  PIECE_TYPES,
  SKIN_CATALOG,
} from '../core/skins.js';

export class ShopView {
  constructor({ storage, audio, onSkinsChanged }) {
    this.storage = storage;
    this.audio = audio;
    this.onSkinsChanged = onSkinsChanged;
    this.selectedPiece = 'p';
    this.locked = false;

    this.modal = document.getElementById('shop-modal');
    this.btnOpen = document.getElementById('btn-open-shop');
    this.btnClose = document.getElementById('btn-close-shop');
    this.lobbyCoinsEl = document.getElementById('lobby-coins-val');
    this.shopCoinsEl = document.getElementById('shop-coins-val');
    this.tabsEl = document.getElementById('shop-piece-tabs');
    this.gridEl = document.getElementById('shop-skin-grid');

    this.btnOpen?.addEventListener('click', () => {
      if (this.locked) return;
      this.open();
    });
    this.btnClose?.addEventListener('click', () => this.close());
    this.modal?.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });

    this.refreshCoins();
  }

  setLocked(isLocked) {
    this.locked = Boolean(isLocked);
    if (this.btnOpen) this.btnOpen.disabled = this.locked;
    if (this.locked) this.close();
  }

  refreshCoins() {
    const eco = this.storage.getEconomy();
    if (this.lobbyCoinsEl) this.lobbyCoinsEl.textContent = String(eco.coins);
    if (this.shopCoinsEl) this.shopCoinsEl.textContent = String(eco.coins);
  }

  open() {
    if (this.locked) return;
    this.refreshCoins();
    this.render();
    this.modal?.classList.remove('hidden');
  }

  close() {
    this.modal?.classList.add('hidden');
  }

  render() {
    const eco = this.storage.getEconomy();
    this.refreshCoins();

    // Render 6 piece tabs
    if (this.tabsEl) {
      this.tabsEl.innerHTML = '';
      for (const pt of PIECE_TYPES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `piece-tab ${this.selectedPiece === pt ? 'active' : ''}`;
        const eqSkin = eco.equippedSkins[pt] || 'classic';
        btn.innerHTML = `${createPieceSvg(pt, 'w', eqSkin, '')}`;
        const svg = btn.querySelector('svg');
        if (svg) {
          svg.style.width = '20px';
          svg.style.height = '20px';
        }
        const label = document.createElement('span');
        label.textContent = PIECE_NAMES[pt];
        btn.appendChild(label);
        btn.addEventListener('click', () => {
          this.selectedPiece = pt;
          this.render();
        });
        this.tabsEl.appendChild(btn);
      }
    }

    // Render skin cards for selected piece
    if (this.gridEl) {
      this.gridEl.innerHTML = '';
      const equippedId = eco.equippedSkins[this.selectedPiece] || 'classic';

      for (const skin of SKIN_CATALOG) {
        const owned = eco.ownedSkins.includes(skin.id);
        const isEquipped = equippedId === skin.id;

        const card = document.createElement('div');
        card.className = `skin-card ${isEquipped ? 'equipped' : ''}`;

        const preview = document.createElement('div');
        preview.className = 'skin-preview';
        preview.innerHTML = `${createPieceSvg(this.selectedPiece, 'w', skin.id, '')}${createPieceSvg(this.selectedPiece, 'b', skin.id, '')}`;

        const nameEl = document.createElement('div');
        nameEl.className = 'skin-name';
        nameEl.textContent = skin.name;

        let tagEl = null;
        if (skin.isChristmas && skin.tag) {
          tagEl = document.createElement('span');
          tagEl.className = 'skin-tag';
          tagEl.textContent = skin.tag;
        }

        const actions = document.createElement('div');
        actions.className = 'skin-actions';

        if (!owned) {
          const buyBtn = document.createElement('button');
          buyBtn.type = 'button';
          buyBtn.className = 'btn btn-primary';
          buyBtn.disabled = eco.coins < skin.price;
          buyBtn.textContent = `Comprar (${skin.price} 🪙)`;
          buyBtn.addEventListener('click', () => {
            const res = this.storage.buySkin(skin.id);
            if (res.ok) {
              this.storage.equipSkin(this.selectedPiece, skin.id);
              this.audio?.playRouletteWin();
              this.onSkinsChanged?.(this.storage.getEconomy().equippedSkins);
              this.render();
            }
          });
          actions.appendChild(buyBtn);
        } else {
          const eqBtn = document.createElement('button');
          eqBtn.type = 'button';
          eqBtn.className = isEquipped ? 'btn btn-dark' : 'btn btn-ghost';
          eqBtn.disabled = isEquipped;
          eqBtn.textContent = isEquipped ? `Equipado (${PIECE_NAMES[this.selectedPiece]}) ✓` : `Equipar no ${PIECE_NAMES[this.selectedPiece]}`;
          eqBtn.addEventListener('click', () => {
            this.storage.equipSkin(this.selectedPiece, skin.id);
            this.audio?.playMove();
            this.onSkinsChanged?.(this.storage.getEconomy().equippedSkins);
            this.render();
          });
          actions.appendChild(eqBtn);

          const allBtn = document.createElement('button');
          allBtn.type = 'button';
          allBtn.className = 'btn btn-ghost';
          allBtn.textContent = 'Equipar em todas';
          allBtn.addEventListener('click', () => {
            this.storage.equipSkinAll(skin.id);
            this.audio?.playMove();
            this.onSkinsChanged?.(this.storage.getEconomy().equippedSkins);
            this.render();
          });
          actions.appendChild(allBtn);
        }

        if (tagEl) card.append(preview, tagEl, nameEl, actions);
        else card.append(preview, nameEl, actions);
        this.gridEl.appendChild(card);
      }
    }
  }
}
