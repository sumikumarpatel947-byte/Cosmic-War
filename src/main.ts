import './styles.css';
import Phaser from 'phaser';
import { PlayScene } from './scenes/PlayScene';
import { bootState, qaMode } from './game/boot';
import { initTouchControls } from './game/touch';
import { sound } from './game/sound';
import { loadSave, storeSave } from './game/powers';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game',
  width: 1280,
  height: 720,
  backgroundColor: '#04060f',
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 1900 },
      debug: false,
    },
  },
  fps: {
    deltaHistory: 10,
  },
  render: {
    antialias: true,
    roundPixels: true,
  },
  scene: [PlayScene],
};

sound.muted = loadSave().muted;

const game = new Phaser.Game(config);

if (qaMode) {
  (window as unknown as { __game?: Phaser.Game }).__game = game;
}

const overlay = document.getElementById('play-overlay');
const playBtn = document.getElementById('play-btn');
const muteBtn = document.getElementById('mute-btn');

const ICON_ON =
  '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path class="waves" d="M15.5 8.5a5 5 0 0 1 0 7"/><path class="waves" d="M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
const ICON_OFF =
  '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4V5z"/><line x1="16" y1="9" x2="22" y2="15"/><line x1="22" y1="9" x2="16" y2="15"/></svg>';

function refreshMuteIcon(): void {
  if (muteBtn) muteBtn.innerHTML = sound.muted ? ICON_OFF : ICON_ON;
}

function setMuted(muted: boolean): void {
  sound.muted = muted;
  refreshMuteIcon();
  const save = loadSave();
  save.muted = muted;
  storeSave(save);
  // Let the active scene merge the flag into its in-memory save (keeps unsaved coins).
  window.dispatchEvent(new CustomEvent('cosmic-mute-changed'));
}

playBtn?.addEventListener('click', () => {
  sound.unlock();
  sound.ui();
  playBtn.blur();
  overlay?.classList.add('hidden');
  const scene = game.scene.getScene('play') as PlayScene | null;
  if (scene && scene.ready) {
    scene.startMatch();
  } else {
    bootState.startRequested = true;
  }
});

muteBtn?.addEventListener('click', () => {
  sound.unlock();
  setMuted(!sound.muted);
  muteBtn.blur();
});

window.addEventListener('cosmic-mute', () => {
  setMuted(!sound.muted);
});

refreshMuteIcon();
initTouchControls();
