# CHESS // ARENA BRANCA — Chess FPS P2P

Xadrez multiplayer **100% P2P no navegador** (sem backend e sem etapa de build), com estética minimalista em **Arena Branca** (branco, preto e vermelho funcional), onde cada tentativa de captura dispara uma roleta sincronizada e decide o destino da peça em um duelo 3D relâmpago em Three.js.

## Recursos do MVP (v1.0)

- **Rede P2P via WebRTC (Trystero / Nostr):** Criação de sala com código de 4 caracteres, link compartilhável (`?sala=XXXX`), negociação automática em LAN (mesmo Wi-Fi) ou WAN, heartbeat com medição de ping e limite rígido de 2 jogadores por sala.
- **Tabuleiro 2D Sincronizado (`chess.js`):** Validação dupla no Host e Guest, destaque de casas válidas (e casas de captura em vermelho com indicador de duelo), roque, *en passant*, promoção automática para Rainha, xeque e xeque-mate.
- **Roleta Sincronizada (~2s):** Sorteia o minigame da captura com *seed* compartilhada pelo Host.
- **2 Minigames 3D na Arena Branca (`Three.js`):**
  1. **Tiro Normal (FPS Hitscan):** Arena branca 30×30m com pilares de cobertura gerados por *seed*, pistola hitscan (25 corpo / 50 cabeça), 100 HP e rastro de tiro.
  2. **Arrancada (Drag Race 250m):** Pista reta de duas faixas, câmbio manual de 5 marchas com zona verde de RPM, 1 carga de Nitro e obstáculos sincronizados.
- **Controles PC e Mobile:** Detecção automática de dispositivo com WASD + Mouse (Pointer Lock) no PC e Joystick multi-touch + câmera touch + botões táteis no Mobile.
- **Áudio Procedural (Web Audio API):** Efeitos sonoros gerados em tempo real sem arquivos MP3.
- **Persistência Local (`localStorage`):** Preferências (apelido, sensibilidade, volume) e histórico das últimas 30 partidas.
- **Diagnóstico (`F3` ou `?debug=1`):** Exibe estado da FSM, FPS, ping, rota ICE (LAN vs WAN) e contagem de geometrias na GPU.

## Controles

| Modo | PC | Mobile (Touch) |
|---|---|---|
| **Tiro Normal (FPS)** | `WASD` mover • `Mouse` mirar (Pointer Lock) • `Clique` atirar | Joystick esquerdo mover • Arrastar direita mirar • Botão vermelho atirar |
| **Arrancada (Drag Race)** | `Espaço` trocar marcha • `Shift` nitro • `A / D` desviar | Botão vermelho marcha • Botão preto nitro • `◀ / ▶` desviar |

## Como Rodar Localmente

Como o projeto usa ES Modules e `importmap`, basta servir os arquivos estaticamente:

```bash
npx serve .
# ou
python3 -m http.server 8080
```

## Deploy no GitHub Pages

1. Faça push da branch `main` para o GitHub.
2. Em **Settings → Pages**, selecione **Deploy from a branch** → `main` / `/ (root)`.
3. O site estará disponível via HTTPS (obrigatório para WebRTC e Pointer Lock).
