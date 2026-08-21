/* =====================================================================
 * 汤姆赛车 · Tom Racing
 * 原生 Canvas 2D 跑酷赛车小游戏
 * ===================================================================== */

(() => {
  'use strict';

  /* ============== 全局配置 ============== */
  const CONFIG = {
    GRAVITY: 0.85,
    JUMP_VELOCITY: -15,
    GROUND_RATIO: 0.78,
    PLAYER_X_RATIO: 0.18,
    PLAYER_W: 70,
    PLAYER_H: 78,
    PLAYER_DUCK_H: 50,
    BASE_SPEED: 6.2,
    MAX_SPEED: 12,
    SPEED_RAMP: 0.0006, // 每帧加速
    OBSTACLE_MIN_GAP: 280,
    OBSTACLE_MAX_GAP: 560,
    POWERUP_MIN_GAP: 700,
    POWERUP_MAX_GAP: 1400,
    LIVES: 3,
    INVUL_TIME: 90, // 帧数
  };

  /* ============== 赛道配置 ============== */
  const TRACKS = [
    {
      id: 0,
      name: '阳光小镇',
      desc: '阳光明媚的郊区赛道，新手友好',
      difficulty: 1,
      speed: 6.2,
      obstacleRate: 1.0,
      sky: ['#87CEEB', '#FFE680'],
      ground: '#7ED957',
      groundDark: '#5BB33C',
      mountain: '#8FB996',
      cloud: '#FFFFFF',
      accent: '#FFD93D',
      emoji: '🏘️',
    },
    {
      id: 1,
      name: '沙漠公路',
      desc: '黄沙漫天的高速挑战，注意躲闪',
      difficulty: 2,
      speed: 7.4,
      obstacleRate: 1.25,
      sky: ['#FFC785', '#FF8C42'],
      ground: '#E8B96B',
      groundDark: '#C49050',
      mountain: '#A0784F',
      cloud: '#FFE0B2',
      accent: '#FF6B6B',
      emoji: '🏜️',
    },
    {
      id: 2,
      name: '极光雪原',
      desc: '夜色中的极速挑战，老司机专属',
      difficulty: 3,
      speed: 8.5,
      obstacleRate: 1.5,
      sky: ['#1A2456', '#3B2E7E'],
      ground: '#E8EEF4',
      groundDark: '#B8C7D6',
      mountain: '#4A5C8A',
      cloud: '#AAB8E0',
      accent: '#7EE0FF',
      emoji: '❄️',
    },
  ];

  /* ============== DOM 引用 ============== */
  const dom = {
    menuScene: document.getElementById('menuScene'),
    trackScene: document.getElementById('trackScene'),
    gameScene: document.getElementById('gameScene'),
    canvas: document.getElementById('gameCanvas'),
    trackGrid: document.getElementById('trackGrid'),
    menuHighScore: document.getElementById('menuHighScore'),
    hudScore: document.getElementById('hudScore'),
    hudDistance: document.getElementById('hudDistance'),
    hudLives: document.getElementById('hudLives'),
    hudShield: document.getElementById('hudShield'),
    pauseOverlay: document.getElementById('pauseOverlay'),
    gameOverOverlay: document.getElementById('gameOverOverlay'),
    howtoOverlay: document.getElementById('howtoOverlay'),
    finalScore: document.getElementById('finalScore'),
    finalHighScore: document.getElementById('finalHighScore'),
    finalDistance: document.getElementById('finalDistance'),
    resultTitle: document.getElementById('resultTitle'),
    resultEmoji: document.getElementById('resultEmoji'),
    newRecord: document.getElementById('newRecord'),
    toast: document.getElementById('toast'),
  };

  const ctx = dom.canvas.getContext('2d');

  /* ============== 状态 ============== */
  const state = {
    scene: 'menu',
    track: TRACKS[0],
    score: 0,
    distance: 0,
    lives: CONFIG.LIVES,
    speed: CONFIG.BASE_SPEED,
    shield: false,
    invul: 0,
    paused: false,
    over: false,
    bgScroll: [0, 0, 0], // 远/中/近层视差
    obstacleTimer: 0,
    powerupTimer: 0,
    nextObstacleGap: 300,
    nextPowerupGap: 900,
    shake: 0,
    flashRed: 0,
    boostTimer: 0,
    runStart: 0,
  };

  const player = {
    x: 0, y: 0,
    vy: 0,
    width: CONFIG.PLAYER_W,
    height: CONFIG.PLAYER_H,
    baseHeight: CONFIG.PLAYER_H,
    isJumping: false,
    isDucking: false,
    wheelAngle: 0,
    squash: 1, // 拉伸压扁
  };

  const keys = { jump: false, duck: false };
  const obstacles = [];
  const powerups = [];
  const particles = [];
  const stars = []; // 远景星点

  let W = 0, H = 0, groundY = 0;
  let rafId = null;
  let lastTime = 0;

  /* ============== 音频模块 ============== */
  const Audio = {
    ctx: null,
    init() {
      if (this.ctx) return;
      try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {}
    },
    play(freq, dur = 0.08, type = 'square', vol = 0.18, slide = 0) {
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur);
    },
    jump() { this.play(420, 0.12, 'square', 0.15, 280); },
    land() { this.play(180, 0.06, 'square', 0.1, -40); },
    collect() { this.play(880, 0.08, 'triangle', 0.18); setTimeout(() => this.play(1320, 0.1, 'triangle', 0.16), 60); },
    shield() { this.play(660, 0.15, 'sine', 0.16, 220); },
    boost() { this.play(220, 0.2, 'sawtooth', 0.16, 660); },
    hit() { this.play(110, 0.18, 'sawtooth', 0.22, -60); setTimeout(() => this.play(80, 0.18, 'sawtooth', 0.2, -40), 80); },
    over() { [440, 392, 349, 294].forEach((f, i) => setTimeout(() => this.play(f, 0.18, 'triangle', 0.18), i * 110)); },
    btnClick() { this.play(660, 0.05, 'square', 0.1); },
  };

  /* ============== Canvas 尺寸 ============== */
  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = dom.canvas.clientWidth;
    H = dom.canvas.clientHeight;
    dom.canvas.width = W * dpr;
    dom.canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    groundY = H * CONFIG.GROUND_RATIO;
    player.x = W * CONFIG.PLAYER_X_RATIO;
    if (!player.isJumping) player.y = groundY - player.height;
    // 重新生成星点
    stars.length = 0;
    for (let i = 0; i < 40; i++) {
      stars.push({
        x: Math.random() * W,
        y: Math.random() * groundY * 0.7,
        r: Math.random() * 1.4 + 0.4,
        tw: Math.random() * Math.PI * 2,
      });
    }
  }

  /* ============== Toast ============== */
  let toastTimer = null;
  function showToast(msg) {
    dom.toast.textContent = msg;
    dom.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom.toast.classList.remove('show'), 1400);
  }

  /* ============== 场景切换 ============== */
  function showScene(name) {
    [dom.menuScene, dom.trackScene, dom.gameScene].forEach(s => s.classList.remove('scene--active'));
    if (name === 'menu') dom.menuScene.classList.add('scene--active');
    else if (name === 'track') dom.trackScene.classList.add('scene--active');
    else if (name === 'game') dom.gameScene.classList.add('scene--active');
    state.scene = name;
  }

  /* ============== 高分 ============== */
  function getHighScore() { return parseInt(localStorage.getItem('tomRacingHighScore') || '0', 10); }
  function setHighScore(v) {
    const cur = getHighScore();
    if (v > cur) { localStorage.setItem('tomRacingHighScore', String(v)); return true; }
    return false;
  }
  function refreshHighScoreUI() { dom.menuHighScore.textContent = getHighScore(); }

  /* ============== 渲染赛道卡片 ============== */
  function renderTrackCards() {
    dom.trackGrid.innerHTML = TRACKS.map(t => `
      <button class="track-card" data-track="${t.id}" aria-label="${t.name}">
        <div class="track-preview">
          <svg viewBox="0 0 300 160" preserveAspectRatio="none">
            <defs>
              <linearGradient id="sky${t.id}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${t.sky[0]}"/>
                <stop offset="100%" stop-color="${t.sky[1]}"/>
              </linearGradient>
            </defs>
            <rect width="300" height="160" fill="url(#sky${t.id})"/>
            <circle cx="240" cy="35" r="22" fill="${t.cloud}" opacity="0.85"/>
            <ellipse cx="60" cy="40" rx="40" ry="14" fill="${t.cloud}" opacity="0.75"/>
            <polygon points="0,110 60,60 110,90 160,55 220,95 300,70 300,160 0,160" fill="${t.mountain}"/>
            <rect x="0" y="110" width="300" height="50" fill="${t.ground}"/>
            <rect x="0" y="110" width="300" height="6" fill="${t.groundDark}"/>
            <g transform="translate(80,78)">
              <rect x="-2" y="14" width="48" height="20" rx="6" fill="#FF6B6B" stroke="#3D2817" stroke-width="3"/>
              <rect x="6" y="4" width="32" height="16" rx="4" fill="#FFD93D" stroke="#3D2817" stroke-width="3"/>
              <circle cx="8" cy="36" r="6" fill="#3D2817"/>
              <circle cx="36" cy="36" r="6" fill="#3D2817"/>
              <circle cx="8" cy="36" r="2" fill="#FFD93D"/>
              <circle cx="36" cy="36" r="2" fill="#FFD93D"/>
            </g>
            <text x="240" y="142" font-size="36" text-anchor="middle">${t.emoji}</text>
          </svg>
        </div>
        <div class="track-info">
          <div class="track-name">${t.name}</div>
          <div class="track-desc">${t.desc}</div>
          <div class="track-meta">
            <span>难度 <span class="difficulty-stars">${'★'.repeat(t.difficulty)}${'☆'.repeat(3 - t.difficulty)}</span></span>
            <span>速度 ×${t.speed.toFixed(1)}</span>
          </div>
        </div>
      </button>
    `).join('');
  }

  /* ============== 玩家操作 ============== */
  function doJump() {
    if (state.scene !== 'game' || state.paused || state.over) return;
    if (player.isJumping) return;
    if (player.isDucking) { player.isDucking = false; player.height = player.baseHeight; }
    player.vy = CONFIG.JUMP_VELOCITY;
    player.isJumping = true;
    player.squash = 0.7;
    Audio.jump();
    for (let i = 0; i < 6; i++) {
      particles.push(makeParticle(player.x + player.width / 2, player.y + player.height,
        (Math.random() - 0.5) * 4, Math.random() * 2 + 1, '#FFF6E0', 18, 3));
    }
  }

  function startDuck() {
    if (state.scene !== 'game' || state.paused || state.over) return;
    if (player.isJumping) return; // 跳跃中不允许蹲
    player.isDucking = true;
    player.height = CONFIG.PLAYER_DUCK_H;
    player.y = groundY - player.height;
  }
  function endDuck() {
    if (!player.isDucking) return;
    player.isDucking = false;
    player.height = player.baseHeight;
    player.y = groundY - player.height;
  }

  /* ============== 粒子系统 ============== */
  function makeParticle(x, y, vx, vy, color, life, size = 3) {
    return { x, y, vx, vy, color, life, maxLife: life, size };
  }

  function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.18;
      p.life--;
      if (p.life <= 0) particles.splice(i, 1);
    }
  }

  function drawParticles() {
    for (const p of particles) {
      const alpha = p.life / p.maxLife;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * alpha, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /* ============== 障碍物 / 道具生成 ============== */
  function spawnObstacle() {
    const types = ['high', 'low', 'moving'];
    // 难度高时 moving 出现概率提升
    const r = Math.random();
    let type;
    if (state.track.difficulty >= 2 && r < 0.3) type = 'moving';
    else if (r < 0.55) type = 'high';
    else type = 'low';

    let o;
    if (type === 'high') {
      // 高障碍 - 跳过（如路障、垃圾桶）
      const variants = [
        { w: 36, h: 56, draw: drawConeObstacle },
        { w: 40, h: 60, draw: drawTrashObstacle },
        { w: 30, h: 64, draw: drawSignpostObstacle },
      ];
      const v = variants[Math.floor(Math.random() * variants.length)];
      o = { type, x: W + 50, y: groundY - v.h, w: v.w, h: v.h, draw: v.draw, bob: 0 };
    } else if (type === 'low') {
      // 低障碍 - 蹲过（如栏杆、横梁）
      const variants = [
        { w: 90, h: 30, draw: drawBarrierObstacle },
        { w: 70, h: 28, draw: drawBeamObstacle },
      ];
      const v = variants[Math.floor(Math.random() * variants.length)];
      o = { type, x: W + 50, y: groundY - player.baseHeight - 18, w: v.w, h: v.h, draw: v.draw, bob: 0 };
    } else {
      // 移动障碍 - 飞行的乌鸦
      o = {
        type, x: W + 50, y: groundY - 110 - Math.random() * 40,
        w: 44, h: 32, draw: drawBirdObstacle, bob: 0,
        wing: 0, baseY: 0,
      };
      o.baseY = o.y;
    }
    obstacles.push(o);
  }

  function spawnPowerUp() {
    const types = ['cheese', 'cheese', 'cheese', 'shield', 'boost']; // 奶酪更常见
    const type = types[Math.floor(Math.random() * types.length)];
    powerups.push({
      type, x: W + 60, y: groundY - 90 - Math.random() * 60,
      w: 32, h: 32, bob: Math.random() * Math.PI * 2,
    });
  }

  /* ============== 障碍物绘制 ============== */
  function drawConeObstacle(o) {
    const x = o.x, y = o.y, w = o.w, h = o.h;
    // 路障锥
    ctx.fillStyle = '#FF6B6B';
    ctx.strokeStyle = '#3D2817';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // 白条
    ctx.fillStyle = '#FFF6E0';
    ctx.fillRect(x + 4, y + h * 0.45, w - 8, 8);
    ctx.strokeRect(x + 4, y + h * 0.45, w - 8, 8);
  }

  function drawTrashObstacle(o) {
    const x = o.x, y = o.y, w = o.w, h = o.h;
    // 垃圾桶
    ctx.fillStyle = '#5BB33C';
    ctx.strokeStyle = '#3D2817';
    ctx.lineWidth = 3;
    ctx.fillRect(x + 4, y + 12, w - 8, h - 12);
    ctx.strokeRect(x + 4, y + 12, w - 8, h - 12);
    // 盖子
    ctx.fillStyle = '#7ED957';
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + 12, w / 2, 8, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    // 把手
    ctx.fillStyle = '#3D2817';
    ctx.fillRect(x + w / 2 - 4, y + 4, 8, 6);
  }

  function drawSignpostObstacle(o) {
    const x = o.x, y = o.y, w = o.w, h = o.h;
    // 柱子
    ctx.fillStyle = '#8B5E34';
    ctx.strokeStyle = '#3D2817';
    ctx.lineWidth = 3;
    ctx.fillRect(x + w / 2 - 4, y + 20, 8, h - 20);
    ctx.strokeRect(x + w / 2 - 4, y + 20, 8, h - 20);
    // 标牌
    ctx.fillStyle = '#FFD93D';
    ctx.fillRect(x, y, w, 22);
    ctx.strokeRect(x, y, w, 22);
    // 感叹号
    ctx.fillStyle = '#3D2817';
    ctx.font = 'bold 16px Bungee, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', x + w / 2, y + 12);
  }

  function drawBarrierObstacle(o) {
    const x = o.x, y = o.y, w = o.w, h = o.h;
    // 黄黑栏杆
    ctx.strokeStyle = '#3D2817';
    ctx.lineWidth = 3;
    ctx.fillStyle = '#FFD93D';
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    // 黑条纹
    ctx.fillStyle = '#3D2817';
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(x + i * 22, y);
      ctx.lineTo(x + i * 22 + 12, y);
      ctx.lineTo(x + i * 22 + 22, y + h);
      ctx.lineTo(x + i * 22 + 10, y + h);
      ctx.closePath();
      ctx.fill();
    }
    // 支柱
    ctx.fillStyle = '#8B5E34';
    ctx.fillRect(x - 2, y, 6, h + 10);
    ctx.fillRect(x + w - 4, y, 6, h + 10);
  }

  function drawBeamObstacle(o) {
    const x = o.x, y = o.y, w = o.w, h = o.h;
    // 横梁（要蹲下穿过）
    ctx.fillStyle = '#A0784F';
    ctx.strokeStyle = '#3D2817';
    ctx.lineWidth = 3;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    // 钉子
    ctx.fillStyle = '#3D2817';
    ctx.beginPath(); ctx.arc(x + 6, y + h / 2, 3, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + w - 6, y + h / 2, 3, 0, Math.PI * 2); ctx.fill();
    // 两侧立柱
    ctx.fillStyle = '#8B5E34';
    ctx.fillRect(x - 4, y - 8, 6, h + 16);
    ctx.fillRect(x + w - 2, y - 8, 6, h + 16);
    ctx.strokeRect(x - 4, y - 8, 6, h + 16);
    ctx.strokeRect(x + w - 2, y - 8, 6, h + 16);
  }

  function drawBirdObstacle(o) {
    const x = o.x, y = o.y, w = o.w, h = o.h;
    // 飞行的乌鸦
    o.wing += 0.3;
    const flap = Math.sin(o.wing) * 8;
    ctx.fillStyle = '#2A1F3D';
    ctx.strokeStyle = '#1a1024';
    ctx.lineWidth = 2;
    // 身体
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2.4, h / 2.8, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    // 翅膀
    ctx.beginPath();
    ctx.moveTo(x + w / 2 - 4, y + h / 2);
    ctx.quadraticCurveTo(x - 4, y + h / 2 - flap - 6, x - 8, y + h / 2 + flap);
    ctx.lineTo(x + w / 2 + 4, y + h / 2 + 2);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // 头
    ctx.fillStyle = '#2A1F3D';
    ctx.beginPath();
    ctx.arc(x + w - 6, y + h / 2 - 4, 6, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    // 喙
    ctx.fillStyle = '#FFD93D';
    ctx.beginPath();
    ctx.moveTo(x + w - 4, y + h / 2 - 4);
    ctx.lineTo(x + w + 4, y + h / 2 - 2);
    ctx.lineTo(x + w - 4, y + h / 2);
    ctx.closePath();
    ctx.fill();
    // 眼
    ctx.fillStyle = '#FF6B6B';
    ctx.beginPath();
    ctx.arc(x + w - 7, y + h / 2 - 5, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ============== 道具绘制 ============== */
  function drawPowerUp(p) {
    const cx = p.x + p.w / 2;
    const cy = p.y + p.h / 2 + Math.sin(p.bob) * 5;
    // 光晕
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 26);
    grad.addColorStop(0, 'rgba(255, 213, 61, 0.5)');
    grad.addColorStop(1, 'rgba(255, 213, 61, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.fill();

    if (p.type === 'cheese') {
      // 奶酪（黄色三角楔形）
      ctx.fillStyle = '#FFD93D';
      ctx.strokeStyle = '#3D2817';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy + 8);
      ctx.lineTo(cx + 12, cy + 8);
      ctx.lineTo(cx, cy - 10);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // 奶酪洞
      ctx.fillStyle = '#E8B96B';
      ctx.beginPath(); ctx.arc(cx - 3, cy + 3, 2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(cx + 4, cy + 1, 1.6, 0, Math.PI * 2); ctx.fill();
    } else if (p.type === 'shield') {
      // 盾牌
      ctx.fillStyle = '#7ED957';
      ctx.strokeStyle = '#3D2817';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 12);
      ctx.lineTo(cx + 11, cy - 6);
      ctx.lineTo(cx + 11, cy + 4);
      ctx.quadraticCurveTo(cx + 11, cy + 12, cx, cy + 14);
      ctx.quadraticCurveTo(cx - 11, cy + 12, cx - 11, cy + 4);
      ctx.lineTo(cx - 11, cy - 6);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      // 中心十字
      ctx.strokeStyle = '#FFF6E0';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 6); ctx.lineTo(cx, cy + 8);
      ctx.moveTo(cx - 6, cy + 1); ctx.lineTo(cx + 6, cy + 1);
      ctx.stroke();
    } else if (p.type === 'boost') {
      // 闪电
      ctx.fillStyle = '#7EE0FF';
      ctx.strokeStyle = '#3D2817';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 4, cy - 12);
      ctx.lineTo(cx + 6, cy - 12);
      ctx.lineTo(cx, cy - 1);
      ctx.lineTo(cx + 7, cy - 1);
      ctx.lineTo(cx - 4, cy + 13);
      ctx.lineTo(cx + 1, cy + 2);
      ctx.lineTo(cx - 5, cy + 2);
      ctx.closePath();
      ctx.fill(); ctx.stroke();
    }
  }

  /* ============== 玩家绘制（汤姆猫赛车） ============== */
  function drawPlayer() {
    const px = player.x;
    const py = player.y;
    const w = player.width;
    const h = player.height;
    const cx = px + w / 2;
    const cy = py + h / 2;

    // 拖尾粒子
    if (Math.random() < 0.7) {
      particles.push(makeParticle(
        px + 4, py + h - 8,
        -state.speed * 0.4 - Math.random() * 2,
        (Math.random() - 0.5) * 2,
        state.boostTimer > 0 ? '#FFD93D' : '#FFF6E0',
        20, 3.5
      ));
    }

    ctx.save();
    // 闪烁（无敌时间）
    if (state.invul > 0 && Math.floor(state.invul / 4) % 2 === 0) {
      ctx.globalAlpha = 0.4;
    }
    // squash 动画
    const sx = 2 - player.squash;
    const sy = player.squash;
    ctx.translate(cx, py + h);
    ctx.scale(sx, sy);
    ctx.translate(-cx, -(py + h));

    // 车身阴影
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(cx, py + h + 4, w / 2.2, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 车身主体（红色）
    ctx.fillStyle = '#FF6B6B';
    ctx.strokeStyle = '#3D2817';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    roundRect(ctx, px + 4, py + h * 0.42, w - 8, h * 0.42, 8);
    ctx.fill(); ctx.stroke();

    // 车顶（驾驶舱）
    ctx.fillStyle = '#FFD93D';
    ctx.beginPath();
    roundRect(ctx, px + 12, py + h * 0.18, w - 24, h * 0.32, 6);
    ctx.fill(); ctx.stroke();

    // 排气管（蹲下时不画）
    if (!player.isDucking) {
      ctx.fillStyle = '#8B5E34';
      ctx.fillRect(px - 4, py + h * 0.55, 8, 6);
      ctx.strokeRect(px - 4, py + h * 0.55, 8, 6);
    }

    // 汤姆猫头（探出驾驶舱）
    drawTomHead(cx, py + h * 0.08, w * 0.55);

    // 车轮
    player.wheelAngle += state.speed * 0.06;
    drawWheel(px + 14, py + h - 6, 10, player.wheelAngle);
    drawWheel(px + w - 14, py + h - 6, 10, player.wheelAngle);

    // 护盾光环
    if (state.shield) {
      ctx.strokeStyle = 'rgba(126, 217, 87, 0.8)';
      ctx.lineWidth = 3;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.ellipse(cx, py + h / 2, w * 0.85, h * 0.7, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  function drawTomHead(cx, cy, size) {
    const s = size;
    // 头部（灰色）
    ctx.fillStyle = '#B8B8C8';
    ctx.strokeStyle = '#3D2817';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(cx, cy, s / 2, s / 2.4, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    // 耳朵（左/右）
    ctx.fillStyle = '#B8B8C8';
    ctx.beginPath();
    ctx.moveTo(cx - s / 2, cy - 4);
    ctx.lineTo(cx - s / 2 - 6, cy - 14);
    ctx.lineTo(cx - s / 4, cy - 8);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + s / 2, cy - 4);
    ctx.lineTo(cx + s / 2 + 6, cy - 14);
    ctx.lineTo(cx + s / 4, cy - 8);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // 耳朵内粉色
    ctx.fillStyle = '#FFB6C1';
    ctx.beginPath();
    ctx.moveTo(cx - s / 2 + 2, cy - 5);
    ctx.lineTo(cx - s / 2 - 2, cy - 11);
    ctx.lineTo(cx - s / 4 + 1, cy - 8);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + s / 2 - 2, cy - 5);
    ctx.lineTo(cx + s / 2 + 2, cy - 11);
    ctx.lineTo(cx + s / 4 - 1, cy - 8);
    ctx.closePath(); ctx.fill();

    // 白色脸颊
    ctx.fillStyle = '#FFF6E0';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2, s / 3, s / 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 眼睛（白底黑瞳）
    ctx.fillStyle = '#FFF';
    ctx.beginPath();
    ctx.arc(cx - 6, cy - 2, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 6, cy - 2, 4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3D2817';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx - 6, cy - 2, 4, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 6, cy - 2, 4, 0, Math.PI * 2); ctx.stroke();

    // 瞳孔（看向前进方向）
    ctx.fillStyle = '#3D2817';
    ctx.beginPath();
    ctx.arc(cx - 5, cy - 2, 2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 7, cy - 2, 2, 0, Math.PI * 2); ctx.fill();

    // 鼻子
    ctx.fillStyle = '#FF6B6B';
    ctx.beginPath();
    ctx.moveTo(cx - 3, cy + 3);
    ctx.lineTo(cx + 3, cy + 3);
    ctx.lineTo(cx, cy + 6);
    ctx.closePath();
    ctx.fill();

    // 嘴（笑）
    ctx.strokeStyle = '#3D2817';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 6);
    ctx.lineTo(cx, cy + 9);
    ctx.moveTo(cx, cy + 9);
    ctx.quadraticCurveTo(cx - 5, cy + 12, cx - 8, cy + 9);
    ctx.moveTo(cx, cy + 9);
    ctx.quadraticCurveTo(cx + 5, cy + 12, cx + 8, cy + 9);
    ctx.stroke();

    // 胡须
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 8, cy + 4); ctx.lineTo(cx - 14, cy + 2);
    ctx.moveTo(cx - 8, cy + 6); ctx.lineTo(cx - 14, cy + 6);
    ctx.moveTo(cx + 8, cy + 4); ctx.lineTo(cx + 14, cy + 2);
    ctx.moveTo(cx + 8, cy + 6); ctx.lineTo(cx + 14, cy + 6);
    ctx.stroke();
  }

  function drawWheel(cx, cy, r, angle) {
    ctx.fillStyle = '#1a1024';
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFD93D';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(-1.5, -r + 2, 3, r * 1.4);
      ctx.rotate(Math.PI / 2);
    }
    ctx.restore();
    ctx.fillStyle = '#3D2817';
    ctx.beginPath();
    ctx.arc(cx, cy, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ============== 背景绘制（视差） ============== */
  function drawBackground() {
    const t = state.track;
    // 天空渐变
    const sky = ctx.createLinearGradient(0, 0, 0, groundY);
    sky.addColorStop(0, t.sky[0]);
    sky.addColorStop(1, t.sky[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, groundY + 4);

    // 夜间赛道：星点
    if (t.id === 2) {
      for (const s of stars) {
        s.tw += 0.05;
        ctx.globalAlpha = 0.5 + Math.sin(s.tw) * 0.4;
        ctx.fillStyle = '#FFF6E0';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      // 月亮
      ctx.fillStyle = '#FFF6E0';
      ctx.beginPath();
      ctx.arc(W * 0.82, H * 0.15, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = t.sky[1];
      ctx.beginPath();
      ctx.arc(W * 0.82 + 12, H * 0.15 - 8, 28, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // 太阳
      ctx.fillStyle = 'rgba(255, 213, 61, 0.6)';
      ctx.beginPath();
      ctx.arc(W * 0.82, H * 0.18, 36, 0, Math.PI * 2);
      ctx.fill();
    }

    // 远山
    state.bgScroll[0] = (state.bgScroll[0] + state.speed * 0.15) % W;
    drawMountains(state.bgScroll[0], groundY * 0.65, groundY, t.mountain, 0.5);

    // 中山
    state.bgScroll[1] = (state.bgScroll[1] + state.speed * 0.35) % W;
    drawMountains(state.bgScroll[1], groundY * 0.78, groundY, shade(t.mountain, -20), 0.8);

    // 云朵（飘动）
    state.bgScroll[2] = (state.bgScroll[2] + 0.3) % W;
    drawClouds(state.bgScroll[2], t.cloud);

    // 地面
    ctx.fillStyle = t.ground;
    ctx.fillRect(0, groundY, W, H - groundY);
    ctx.fillStyle = t.groundDark;
    ctx.fillRect(0, groundY, W, 8);

    // 地面纹理（草/沙/雪）
    const stripeOffset = (state.distance * state.speed) % 40;
    ctx.fillStyle = shade(t.ground, -15);
    for (let i = -1; i < W / 40 + 1; i++) {
      const x = i * 40 - stripeOffset;
      ctx.fillRect(x, groundY + 16, 20, 4);
    }
    // 小装饰点
    ctx.fillStyle = t.id === 0 ? '#5BB33C' : (t.id === 1 ? '#C49050' : '#B8C7D6');
    const decoOffset = (state.distance * state.speed * 0.6) % 120;
    for (let i = -1; i < W / 120 + 1; i++) {
      const x = i * 120 - decoOffset;
      ctx.beginPath();
      ctx.arc(x, groundY + 22, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawMountains(offset, top, bottom, color, alpha) {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    const peakW = 220;
    const segments = Math.ceil(W / peakW) + 2;
    ctx.moveTo(-offset, bottom);
    for (let i = 0; i <= segments; i++) {
      const x = i * peakW - offset;
      const peakH = bottom - top - (i % 2 === 0 ? 0 : 40);
      ctx.lineTo(x + peakW / 2, bottom - peakH);
      ctx.lineTo(x + peakW, bottom);
    }
    ctx.lineTo(W + 100, bottom);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  function drawClouds(offset, color) {
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.7;
    const positions = [
      { x: 100, y: 60, s: 1 },
      { x: 380, y: 90, s: 0.7 },
      { x: 650, y: 50, s: 1.2 },
      { x: 900, y: 80, s: 0.8 },
      { x: 1200, y: 60, s: 1 },
    ];
    for (const c of positions) {
      const x = ((c.x - offset) % (W + 300) + W + 300) % (W + 300) - 100;
      drawCloud(x, c.y, c.s);
    }
    ctx.globalAlpha = 1;
  }

  function drawCloud(x, y, s) {
    ctx.beginPath();
    ctx.arc(x, y, 18 * s, 0, Math.PI * 2);
    ctx.arc(x + 20 * s, y - 4 * s, 22 * s, 0, Math.PI * 2);
    ctx.arc(x + 44 * s, y, 18 * s, 0, Math.PI * 2);
    ctx.arc(x + 22 * s, y + 8 * s, 16 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  /* ============== 工具函数 ============== */
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function shade(hex, amt) {
    let c = hex.replace('#', '');
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    let r = parseInt(c.substr(0, 2), 16);
    let g = parseInt(c.substr(2, 2), 16);
    let b = parseInt(c.substr(4, 2), 16);
    r = Math.max(0, Math.min(255, r + amt));
    g = Math.max(0, Math.min(255, g + amt));
    b = Math.max(0, Math.min(255, b + amt));
    return `rgb(${r}, ${g}, ${b})`;
  }

  function aabb(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x &&
           a.y < b.y + b.h && a.y + a.h > b.y;
  }

  /* ============== 碰撞处理 ============== */
  function getPlayerHitbox() {
    // 略微缩小碰撞箱，玩家体验更友好
    const pad = 6;
    return {
      x: player.x + pad,
      y: player.y + pad,
      w: player.width - pad * 2,
      h: player.height - pad * 2,
    };
  }

  function handleHit() {
    if (state.invul > 0) return;
    if (state.shield) {
      state.shield = false;
      dom.hudShield.classList.remove('active');
      state.invul = 60;
      state.shake = 14;
      Audio.hit();
      showToast('护盾抵消了一次撞击');
      for (let i = 0; i < 18; i++) {
        const a = Math.random() * Math.PI * 2;
        particles.push(makeParticle(
          player.x + player.width / 2, player.y + player.height / 2,
          Math.cos(a) * 4, Math.sin(a) * 4, '#7ED957', 30, 4
        ));
      }
      return;
    }
    state.lives--;
    state.invul = CONFIG.INVUL_TIME;
    state.shake = 22;
    state.flashRed = 18;
    Audio.hit();
    renderLives();
    if (state.lives <= 0) {
      gameOver();
    } else {
      showToast(`还剩 ${state.lives} 条命`);
    }
  }

  function collectPowerUp(p) {
    Audio.collect();
    if (p.type === 'cheese') {
      addScore(10);
      showToast('+10 奶酪');
    } else if (p.type === 'shield') {
      state.shield = true;
      dom.hudShield.classList.add('active');
      Audio.shield();
      showToast('护盾已激活');
    } else if (p.type === 'boost') {
      state.boostTimer = 180;
      Audio.boost();
      showToast('加速冲刺！');
    }
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      particles.push(makeParticle(
        p.x + p.w / 2, p.y + p.h / 2,
        Math.cos(a) * 3.5, Math.sin(a) * 3.5 - 1,
        p.type === 'shield' ? '#7ED957' : (p.type === 'boost' ? '#7EE0FF' : '#FFD93D'),
        24, 3.5
      ));
    }
  }

  /* ============== HUD ============== */
  function renderLives() {
    let html = '';
    for (let i = 0; i < CONFIG.LIVES; i++) {
      html += `<span class="life-icon ${i >= state.lives ? 'lost' : ''}">❤️</span>`;
    }
    dom.hudLives.innerHTML = html;
  }

  function addScore(v) {
    state.score += v;
    dom.hudScore.textContent = state.score;
  }

  /* ============== 主循环 ============== */
  function update(dt) {
    if (state.paused || state.over) return;

    // 速度递增
    if (state.speed < CONFIG.MAX_SPEED) {
      state.speed += CONFIG.SPEED_RAMP * state.track.obstacleRate;
    }
    // 加速 buff
    const effSpeed = state.speed * (state.boostTimer > 0 ? 1.7 : 1);
    if (state.boostTimer > 0) state.boostTimer--;

    state.distance += effSpeed / 10;
    addScore(0); // 不加分，仅更新
    dom.hudDistance.textContent = `${Math.floor(state.distance)}m`;

    // 玩家物理
    if (player.isJumping) {
      player.y += player.vy;
      player.vy += CONFIG.GRAVITY;
      if (player.y >= groundY - player.height) {
        player.y = groundY - player.height;
        player.vy = 0;
        player.isJumping = false;
        player.squash = 0.7;
        Audio.land();
        for (let i = 0; i < 8; i++) {
          particles.push(makeParticle(
            player.x + player.width / 2 + (Math.random() - 0.5) * 20,
            player.y + player.height,
            (Math.random() - 0.5) * 3, -Math.random() * 2,
            '#FFF6E0', 16, 3
          ));
        }
      }
    }
    // squash 恢复
    if (player.squash < 1) {
      player.squash += 0.06;
      if (player.squash > 1) player.squash = 1;
    }

    // 障碍物生成
    state.obstacleTimer += effSpeed;
    if (state.obstacleTimer >= state.nextObstacleGap) {
      spawnObstacle();
      state.obstacleTimer = 0;
      const minGap = CONFIG.OBSTACLE_MIN_GAP / state.track.obstacleRate;
      const maxGap = CONFIG.OBSTACLE_MAX_GAP / state.track.obstacleRate;
      state.nextObstacleGap = minGap + Math.random() * (maxGap - minGap);
    }

    // 道具生成
    state.powerupTimer += effSpeed;
    if (state.powerupTimer >= state.nextPowerupGap) {
      spawnPowerUp();
      state.powerupTimer = 0;
      state.nextPowerupGap = CONFIG.POWERUP_MIN_GAP + Math.random() * (CONFIG.POWERUP_MAX_GAP - CONFIG.POWERUP_MIN_GAP);
    }

    // 移动障碍 / 障碍物
    const playerBox = getPlayerHitbox();
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const o = obstacles[i];
      o.x -= effSpeed;
      if (o.type === 'moving') {
        o.y = o.baseY + Math.sin(state.distance * 0.05) * 18;
      }
      // 碰撞
      if (aabb(playerBox, o)) {
        handleHit();
        obstacles.splice(i, 1);
        continue;
      }
      if (o.x + o.w < -20) obstacles.splice(i, 1);
    }

    // 道具
    for (let i = powerups.length - 1; i >= 0; i--) {
      const p = powerups[i];
      p.x -= effSpeed;
      p.bob += 0.1;
      if (aabb(playerBox, p)) {
        collectPowerUp(p);
        powerups.splice(i, 1);
        continue;
      }
      if (p.x + p.w < -20) powerups.splice(i, 1);
    }

    // 无敌时间
    if (state.invul > 0) state.invul--;

    // 粒子
    updateParticles();

    // 屏幕震动衰减
    if (state.shake > 0) state.shake *= 0.85;
    if (state.flashRed > 0) state.flashRed--;
  }

  function render() {
    ctx.save();
    // 屏幕震动
    if (state.shake > 0.5) {
      ctx.translate(
        (Math.random() - 0.5) * state.shake,
        (Math.random() - 0.5) * state.shake
      );
    }

    drawBackground();

    // 障碍物
    for (const o of obstacles) o.draw(o);

    // 道具
    for (const p of powerups) drawPowerUp(p);

    // 玩家
    drawPlayer();

    // 粒子
    drawParticles();

    ctx.restore();

    // 红色闪烁覆盖
    if (state.flashRed > 0) {
      ctx.fillStyle = `rgba(255, 50, 50, ${state.flashRed / 18 * 0.4})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 加速线
    if (state.boostTimer > 0) {
      ctx.strokeStyle = 'rgba(255, 213, 61, 0.6)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const y = (state.distance * 30 + i * 80) % H;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(60, y);
        ctx.stroke();
      }
    }
  }

  function loop(ts) {
    if (state.scene !== 'game') return;
    const dt = Math.min(ts - lastTime, 33);
    lastTime = ts;
    update(dt);
    render();
    rafId = requestAnimationFrame(loop);
  }

  /* ============== 游戏开始 / 结束 ============== */
  function startGame(trackId) {
    Audio.init();
    state.track = TRACKS[trackId] || TRACKS[0];
    state.score = 0;
    state.distance = 0;
    state.lives = CONFIG.LIVES;
    state.speed = state.track.speed;
    state.shield = false;
    state.invul = 0;
    state.paused = false;
    state.over = false;
    state.boostTimer = 0;
    state.shake = 0;
    state.flashRed = 0;
    state.bgScroll = [0, 0, 0];
    state.obstacleTimer = 0;
    state.powerupTimer = 0;
    state.nextObstacleGap = 320;
    state.nextPowerupGap = 900;
    obstacles.length = 0;
    powerups.length = 0;
    particles.length = 0;

    player.height = player.baseHeight = CONFIG.PLAYER_H;
    player.isJumping = false;
    player.isDucking = false;
    player.vy = 0;
    player.squash = 1;

    resizeCanvas();
    player.x = W * CONFIG.PLAYER_X_RATIO;
    player.y = groundY - player.height;

    dom.hudScore.textContent = '0';
    dom.hudDistance.textContent = '0m';
    dom.hudShield.classList.remove('active');
    renderLives();

    dom.pauseOverlay.classList.remove('active');
    dom.gameOverOverlay.classList.remove('active');
    showScene('game');

    lastTime = performance.now();
    cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(loop);
  }

  function gameOver() {
    state.over = true;
    Audio.over();
    const isRecord = setHighScore(state.score);
    refreshHighScoreUI();
    dom.finalScore.textContent = state.score;
    dom.finalHighScore.textContent = getHighScore();
    dom.finalDistance.textContent = `${Math.floor(state.distance)}m`;
    dom.newRecord.classList.toggle('show', isRecord);
    if (isRecord) {
      dom.resultTitle.textContent = '新纪录！';
      dom.resultEmoji.textContent = '🏆';
    } else {
      dom.resultTitle.textContent = '本局结束';
      dom.resultEmoji.textContent = state.distance > 500 ? '🏁' : '💪';
    }
    setTimeout(() => dom.gameOverOverlay.classList.add('active'), 400);
  }

  function pauseGame() {
    if (state.over) return;
    state.paused = true;
    dom.pauseOverlay.classList.add('active');
  }
  function resumeGame() {
    state.paused = false;
    dom.pauseOverlay.classList.remove('active');
    lastTime = performance.now();
  }

  /* ============== 事件 ============== */
  function bindEvents() {
    // 全局按钮（事件委托）
    document.body.addEventListener('click', (e) => {
      const t = e.target.closest('[data-action]');
      if (!t) return;
      const action = t.dataset.action;
      Audio.btnClick();
      switch (action) {
        case 'start': showScene('track'); break;
        case 'howto': dom.howtoOverlay.classList.add('active'); break;
        case 'close-howto': dom.howtoOverlay.classList.remove('active'); break;
        case 'back-to-menu': showScene('menu'); break;
        case 'pause': pauseGame(); break;
        case 'resume': resumeGame(); break;
        case 'replay': startGame(state.track.id); break;
        case 'quit':
          cancelAnimationFrame(rafId);
          state.scene = 'menu';
          dom.gameOverOverlay.classList.remove('active');
          dom.pauseOverlay.classList.remove('active');
          showScene('menu');
          break;
      }
    });

    // 赛道选择
    dom.trackGrid.addEventListener('click', (e) => {
      const card = e.target.closest('.track-card');
      if (!card) return;
      const id = parseInt(card.dataset.track, 10);
      Audio.btnClick();
      startGame(id);
    });

    // 键盘
    window.addEventListener('keydown', (e) => {
      // 防止页面滚动
      if ([' ', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
      }
      if (state.scene !== 'game') return;
      if (e.repeat) return;
      switch (e.key) {
        case ' ':
        case 'ArrowUp':
        case 'w':
        case 'W':
          if (state.paused) return;
          doJump();
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          if (state.paused) return;
          startDuck();
          break;
        case 'p':
        case 'P':
        case 'Escape':
          if (state.over) return;
          state.paused ? resumeGame() : pauseGame();
          break;
      }
    });
    window.addEventListener('keyup', (e) => {
      if (state.scene !== 'game') return;
      switch (e.key) {
        case 'ArrowDown':
        case 's':
        case 'S':
          endDuck();
          break;
      }
    });

    // 触摸控制（移动端）
    const jumpBtn = document.querySelector('.mc-jump');
    const duckBtn = document.querySelector('.mc-duck');
    if (jumpBtn) {
      const onJump = (e) => { e.preventDefault(); doJump(); };
      jumpBtn.addEventListener('touchstart', onJump, { passive: false });
      jumpBtn.addEventListener('mousedown', onJump);
    }
    if (duckBtn) {
      const onDuckStart = (e) => { e.preventDefault(); startDuck(); };
      const onDuckEnd = (e) => { e.preventDefault(); endDuck(); };
      duckBtn.addEventListener('touchstart', onDuckStart, { passive: false });
      duckBtn.addEventListener('touchend', onDuckEnd, { passive: false });
      duckBtn.addEventListener('mousedown', onDuckStart);
      duckBtn.addEventListener('mouseup', onDuckEnd);
      duckBtn.addEventListener('mouseleave', onDuckEnd);
    }

    // 游戏画面点击=跳跃（移动端兜底）
    dom.canvas.addEventListener('touchstart', (e) => {
      if (state.scene !== 'game' || state.paused || state.over) return;
      // 排除按下底部按钮区域
      const touch = e.touches[0];
      if (touch && touch.clientY > window.innerHeight * 0.7) return;
      e.preventDefault();
      doJump();
    }, { passive: false });

    // 窗口尺寸变化
    window.addEventListener('resize', () => {
      if (state.scene === 'game') resizeCanvas();
    });

    // 失焦自动暂停
    window.addEventListener('blur', () => {
      if (state.scene === 'game' && !state.over) pauseGame();
    });
  }

  /* ============== 初始化 ============== */
  function init() {
    renderTrackCards();
    refreshHighScoreUI();
    bindEvents();
    showScene('menu');
  }

  init();
})();
