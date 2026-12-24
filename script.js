	const canvas = document.getElementById('gameCanvas');
	const ctx = canvas.getContext('2d');
	const scoreEl = document.getElementById('score');
	const livesEl = document.getElementById('lives');
	const bestEl = document.getElementById('best');
	const restartBtn = document.getElementById('restartBtn');
	const backgroundMusic = document.getElementById('backgroundMusic');
	const musicTrackLabel = document.getElementById('musicTrackLabel');
	const musicTracks = [
	  { title: 'Tomomi Kato - Stars', src: 'audio/tomomi-kato-stars-274911.mp3'},
    { title: 'SergeQuadrado - Night Stars 2', src: 'audio/sergequadrado-night-stars-2-593221.mp3'},
    { title: 'LofCosmos - Whispering Stars', src: 'audio/lofcosmos-whispering-stars-lofi-319187.mp3'}
  ];

	let audioCtx = null;
	let masterGain = null;
	let musicEnabled = localStorage.getItem('starDodgeMusic') !== 'off';
	const savedNextTrackIndex = Number(localStorage.getItem('starDodgeNextMusicTrack'));
	let nextMusicTrackIndex = Number.isInteger(savedNextTrackIndex) &&
	  savedNextTrackIndex >= 0 &&
	  savedNextTrackIndex < musicTracks.length
		? savedNextTrackIndex
		: 0;
	backgroundMusic.muted = !musicEnabled;
	backgroundMusic.volume = 0.35;
	musicTrackLabel.textContent = `Next song: ${musicTracks[nextMusicTrackIndex].title}`;

	function getAudioContext() {
	  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
	  if (!masterGain) {
		masterGain = audioCtx.createGain();
		masterGain.gain.value = musicEnabled ? 1 : 0;
		masterGain.connect(audioCtx.destination);
	  }
	  if (audioCtx.state === 'suspended') audioCtx.resume();
	  return audioCtx;
	}

	function startMusic() {
	  if (!musicEnabled || game.state !== 'playing') return;
	  const playback = backgroundMusic.play();
	  if (playback) {
		playback.catch((error) => console.error('Unable to play background music:', error));
	  }
	}

	function stopMusic() {
	  backgroundMusic.pause();
	}

	function setMusicEnabled(enabled) {
	  musicEnabled = enabled;
	  localStorage.setItem('starDodgeMusic', enabled ? 'on' : 'off');
	  backgroundMusic.muted = !enabled;
	  if (audioCtx && masterGain) {
		masterGain.gain.setValueAtTime(enabled ? 1 : 0, audioCtx.currentTime);
	  }
	  const button = document.getElementById('musicToggleButton');
	  if (button) {
		button.textContent = enabled ? 'Music: On' : 'Music: Off';
		button.setAttribute('aria-pressed', String(enabled));
	  }
	  if (enabled) {
		if (game.state === 'playing') startMusic();
	  } else {
		stopMusic();
	  }
	}

	function playTinkle() {
	  try {
		if (!musicEnabled) return;
		const context = getAudioContext();
		const osc = context.createOscillator();
		const gain = context.createGain();
		osc.type = 'sine';
		osc.frequency.setValueAtTime(880, context.currentTime);
		osc.frequency.exponentialRampToValueAtTime(1760, context.currentTime + 0.3);
		gain.gain.setValueAtTime(0.2, context.currentTime);
		gain.gain.exponentialRampToValueAtTime(0.01, context.currentTime + 0.3);
		osc.connect(gain);
		gain.connect(masterGain);
		osc.start();
		osc.stop(context.currentTime + 0.3);
	  } catch (e) {}
	}

	const game = {
	  state: 'ready',
	  score: 0,
	  best: Number(localStorage.getItem('starDodgeBest') || 0),
	  lives: 3,
	  lastTime: 0,
	  spawnTimer: 0,
	  starTimer: 0,
	  allStarTimer: 0,
	  has100Animation: 0,
	  shieldTime: 0,
	  player: null,
	  projectiles: [],
	  stars: [],
	  allStars: [],
	  particles: []
	};

	const keys = { left: false, right: false };
	const movementSources = { left: new Set(), right: new Set() };
	const activePointerDirections = new Map();

	function updateMovementKeys() {
	  keys.left = movementSources.left.size > 0;
	  keys.right = movementSources.right.size > 0;
	}

	function clearMovementInput() {
	  movementSources.left.clear();
	  movementSources.right.clear();
	  activePointerDirections.clear();
	  updateMovementKeys();
	}

	function updateHUD() {
	  scoreEl.textContent = String(game.score);
	  livesEl.textContent = String(game.lives);
	  bestEl.textContent = String(game.best);
	}

	function resetGame() {
	  clearMovementInput();
	  game.score = 0;
	  game.lives = 3;
	  game.spawnTimer = 0;
	  game.starTimer = 0;
	  game.allStarTimer = 5.0;
	  game.has100Animation = 0;
	  game.shieldTime = 0;
	  game.projectiles = [];
	  game.stars = [];
	  game.allStars = [];
	  game.particles = [];
	  game.player = {
		x: canvas.width / 2,
		y: canvas.height - 52,
		width: 32,
		height: 36,
		speed: 420,
		color: '#7cf3ff'
	  };
	  updateHUD();
	  restartBtn.textContent = 'START';
	}

	function startGame() {
	  resetGame();
	  game.state = 'playing';
	  const selectedTrackIndex = nextMusicTrackIndex;
	  const selectedTrack = musicTracks[selectedTrackIndex];
	  backgroundMusic.src = selectedTrack.src;
	  backgroundMusic.load();
	  musicTrackLabel.textContent = `${musicEnabled ? 'Now playing' : 'Selected track'}: ${selectedTrack.title}`;
	  nextMusicTrackIndex = (selectedTrackIndex + 1) % musicTracks.length;
	  localStorage.setItem('starDodgeNextMusicTrack', String(nextMusicTrackIndex));
	  startMusic();
	  requestAnimationFrame(loop);
	}

	function endGame() {
	  game.state = 'gameover';
	  clearMovementInput();
	  stopMusic();
	  musicTrackLabel.textContent = `Next song: ${musicTracks[nextMusicTrackIndex].title}`;
	  if (game.score > game.best) {
		game.best = game.score;
		localStorage.setItem('starDodgeBest', String(game.best));
	  }
	  updateHUD();
	  if (authSession && game.best > 0) {
		publishBestScore(game.best);
	  }
	  restartBtn.textContent = 'Play Again';
	}

	function spawnMeteor() {
  const radius = 10 + Math.random() * 18;
  const x = radius + Math.random() * (canvas.width - radius * 2);
  
  // This stops the speed multiplier from going past 1.8 (80% faster)
  const speedMultiplier = Math.min(1.5, 1 + (game.score * 0.005));
  const speed = (140 + Math.random() * 180) * speedMultiplier;
  
  game.projectiles.push({
	x,
	y: -radius,
	radius,
	speed,
	drift: (Math.random() - 0.5) * 90,
	rotation: Math.random() * Math.PI * 2
  });
}

	function spawnStar() {
	  const radius = 8 + Math.random() * 6;
	  const x = radius + Math.random() * (canvas.width - radius * 2);
	  const speed = 140 + Math.random() * 100;
	  game.stars.push({
		x,
		y: -radius,
		radius,
		speed,
		pulse: Math.random() * Math.PI * 2
	  });
	}

	function spawnAllStar() {
	  const radius = 14;
	  const x = radius + Math.random() * (canvas.width - radius * 2);
	  game.allStars.push({
		x,
		y: -radius,
		radius,
		speed: 160,
		pulse: 0
	  });
	}

	function createBurst(x, y, color, amount = 12) {
	  for (let i = 0; i < amount; i++) {
		const angle = Math.random() * Math.PI * 2;
		const velocity = 40 + Math.random() * 120;
		game.particles.push({
		  x, y,
		  radius: 2 + Math.random() * 3,
		  dx: Math.cos(angle) * velocity,
		  dy: Math.sin(angle) * velocity,
		  life: 0.8 + Math.random() * 0.6,
		  color
		});
	  }
	}

	function handleInput(dt) {
	  if (!game.player) return;
	  if (keys.left) game.player.x -= game.player.speed * dt;
	  if (keys.right) game.player.x += game.player.speed * dt;
	  game.player.x = Math.max(22, Math.min(canvas.width - 22, game.player.x));
	}

	function updateObstacles(dt) {
	  const player = game.player;
	  if (!player) return;

	  if (game.shieldTime > 0) game.shieldTime -= dt;

	  game.spawnTimer -= dt;
	  if (game.spawnTimer <= 0) {
		spawnMeteor();
		game.spawnTimer = Math.max(0.2, 1.05 - game.score * 0.015);
	  }

	  game.starTimer -= dt;
	  if (game.starTimer <= 0) {
		spawnStar();
		game.starTimer = 1.4 + Math.random() * 1.3;
	  }

	  game.allStarTimer -= dt;
	  if (game.allStarTimer <= 0) {
		spawnAllStar();
		game.allStarTimer = 8 + Math.random() * 6;
	  }

	  if (game.has100Animation > 0) {
		game.has100Animation -= dt;
	  }

	  // Meteors collision
	  for (let i = game.projectiles.length - 1; i >= 0; i--) {
		const m = game.projectiles[i];
		m.y += m.speed * dt;
		m.x += m.drift * dt;
		m.rotation += dt * 2.3;

		if (m.y - m.radius > canvas.height) {
		  game.projectiles.splice(i, 1);
		  continue;
		}

		const dist = Math.hypot(m.x - player.x, m.y - (player.y + player.height * 0.5));
		if (dist < m.radius + 18) {
		  game.projectiles.splice(i, 1);
		  if (game.shieldTime <= 0) {
			game.lives -= 1;
			createBurst(m.x, m.y, '#ff6b7d', 20);
			if (game.lives <= 0) {
			  endGame();
			  return;
			}
		  } else {
			createBurst(m.x, m.y, '#7cf3ff', 15);
		  }
		  updateHUD();
		}
	  }

	  // Normal stars collision
	  for (let i = game.stars.length - 1; i >= 0; i--) {
		const s = game.stars[i];
		s.y += s.speed * dt;
		s.pulse += dt * 6;

		const dist = Math.hypot(s.x - player.x, s.y - (player.y + player.height * 0.5));
		if (dist < s.radius + 18) {
		  const oldScore = game.score;
		  game.stars.splice(i, 1);
		  game.score += 10;
		  createBurst(s.x, s.y, '#7dffb4', 14);

		  // Check if crossed 100
		  if (oldScore < 100 && game.score >= 100) {
			playTinkle();
			game.has100Animation = 2.0;
		  }

		  if (game.score > game.best) {
			game.best = game.score;
			localStorage.setItem('starDodgeBest', String(game.best));
		  }
		  updateHUD();
		} else if (s.y - s.radius > canvas.height) {
		  game.stars.splice(i, 1);
		}
	  }

	  // All-star powerup collision
	  for (let i = game.allStars.length - 1; i >= 0; i--) {
		const as = game.allStars[i];
		as.y += as.speed * dt;
		as.pulse += dt * 8;

		const dist = Math.hypot(as.x - player.x, as.y - (player.y + player.height * 0.5));
		if (dist < as.radius + 18) {
		  game.allStars.splice(i, 1);
		  game.score += 50;
		  game.shieldTime = 10.0; // 5 seconds shield
		  playTinkle();
		  createBurst(as.x, as.y, '#ffb454', 25);
		  if (game.score > game.best) {
			game.best = game.score;
			localStorage.setItem('starDodgeBest', String(game.best));
		  }
		  updateHUD();
		} else if (as.y - as.radius > canvas.height) {
		  game.allStars.splice(i, 1);
		}
	  }

	  // Particles
	  for (let i = game.particles.length - 1; i >= 0; i--) {
		const p = game.particles[i];
		p.x += p.dx * dt;
		p.y += p.dy * dt;
		p.life -= dt;
		if (p.life <= 0) game.particles.splice(i, 1);
	  }
	}

	function drawBackground() {
	  ctx.clearRect(0, 0, canvas.width, canvas.height);
	  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
	  sky.addColorStop(0, '#131c31');
	  sky.addColorStop(1, '#020305');
	  ctx.fillStyle = sky;
	  ctx.fillRect(0, 0, canvas.width, canvas.height);

	  for (let i = 0; i < 80; i++) {
		const x = ((i * 137.11) % canvas.width);
		const y = ((i * 79.37) % (canvas.height + 40)) - 20;
		const radius = 1 + (i % 3);
		ctx.fillStyle = 'rgba(255,255,255,' + (0.4 + (i % 5) * 0.1).toFixed(2) + ')';
		ctx.beginPath();
		ctx.arc(x, y, radius, 0, Math.PI * 2);
		ctx.fill();
	  }
	}

	function drawPlayer() {
	  const p = game.player;
	  if (!p) return;

	  ctx.save();
	  ctx.translate(p.x, p.y);

	  if (game.shieldTime > 0) {
		ctx.strokeStyle = '#ffb454';
		ctx.lineWidth = 3;
		ctx.beginPath();
		ctx.arc(0, 0, p.width, 0, Math.PI * 2);
		ctx.stroke();
	  }

	  ctx.fillStyle = p.color;
	  ctx.beginPath();
	  ctx.moveTo(0, -p.height / 2);
	  ctx.lineTo(p.width / 2, p.height / 2);
	  ctx.lineTo(0, p.height / 4);
	  ctx.lineTo(-p.width / 2, p.height / 2);
	  ctx.closePath();
	  ctx.fill();

	  ctx.fillStyle = '#fff';
	  ctx.fillRect(-4, -8, 8, 14);
	  ctx.restore();
	}

	function drawMeteor(m) {
	  ctx.save();
	  ctx.translate(m.x, m.y);
	  ctx.rotate(m.rotation);
	  ctx.fillStyle = '#b5bfd5';
	  ctx.beginPath();
	  ctx.moveTo(-m.radius, 0);
	  ctx.lineTo(-m.radius * 0.5, -m.radius * 1.1);
	  ctx.lineTo(m.radius * 0.4, -m.radius * 0.9);
	  ctx.lineTo(m.radius, -m.radius * 0.2);
	  ctx.lineTo(m.radius * 0.9, m.radius * 0.9);
	  ctx.lineTo(0, m.radius * 1.1);
	  ctx.lineTo(-m.radius * 0.9, m.radius * 0.7);
	  ctx.closePath();
	  ctx.fill();
	  ctx.restore();
	}

	function drawStar(s, isAllStar = false) {
	  const points = 5;
	  const outer = s.radius;
	  const inner = s.radius * 0.45;
	  ctx.save();
	  ctx.translate(s.x, s.y);
	  ctx.rotate(s.pulse * 0.4);
	  ctx.fillStyle = isAllStar ? '#4DFF97' : '#ffd76a';
	  ctx.beginPath();
	  for (let i = 0; i < points * 2; i++) {
		const angle = (Math.PI / points) * i - Math.PI / 2;
		const radius = i % 2 === 0 ? outer : inner;
		const px = Math.cos(angle) * radius;
		const py = Math.sin(angle) * radius;
		if (i === 0) ctx.moveTo(px, py);
		else ctx.lineTo(px, py);
	  }
	  ctx.closePath();
	  ctx.fill();
	  ctx.restore();
	}

	function drawParticles() {
	  for (const p of game.particles) {
		ctx.fillStyle = p.color + 'dd';
		ctx.beginPath();
		ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
		ctx.fill();
	  }
	}

	function drawAnimations() {
	  if (game.has350Animation > 0) {
		ctx.save();
		ctx.font = '700 36px Arial';
		ctx.fillStyle = '#7dffb4';
		ctx.textAlign = 'center';
		ctx.shadowColor = '#7dffb4';
		ctx.shadowBlur = 15;
		ctx.fillText('⭐ 350 POINTSSSS! AWESOME! ⭐', canvas.width / 2, 120);
		ctx.restore();
	  }
	}

	function drawGameOver() {
	  ctx.fillStyle = 'rgba(4, 8, 18, 0.63)';
	  ctx.fillRect(0, 0, canvas.width, canvas.height);

	  ctx.fillStyle = '#FF4D4D';
	  ctx.textAlign = 'center';
	  ctx.font = '700 50px Helvetica';
	  ctx.fillText('GAME OVER', canvas.width / 2, canvas.height / 2 - 10);
	  ctx.font = '600 22px Arial';
	  ctx.fillStyle = '#b6caef';
	  ctx.fillText('Final Score: ' + game.score, canvas.width / 2, canvas.height / 2 + 30);
	}

	function update(dt) {
	  if (game.state !== 'playing') return;
	  handleInput(dt);
	  updateObstacles(dt);
	}

	function render() {
	  drawBackground();
	  if (game.player) drawPlayer();
	  for (const m of game.projectiles) drawMeteor(m);
	  for (const s of game.stars) drawStar(s);
	  for (const as of game.allStars) drawStar(as, true);
	  drawParticles();
	  drawAnimations();
	  if (game.state === 'gameover') drawGameOver();
	}

	function loop(timestamp) {
	  const dt = Math.min(0.035, (timestamp - game.lastTime) / 1000 || 0.016);
	  game.lastTime = timestamp;

	  update(dt);
	  render();

	  if (game.state === 'playing') {
		requestAnimationFrame(loop);
	  }
	}

	function handleKeyChange(event, isPressed) {
	  let direction = null;
	  if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') direction = 'left';
	  if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') direction = 'right';
	  if (!direction) return;

	  const source = `keyboard:${event.code || event.key.toLowerCase()}`;
	  if (isPressed) movementSources[direction].add(source);
	  else movementSources[direction].delete(source);
	  updateMovementKeys();
	}

	document.addEventListener('keydown', (event) => {
	  if (document.querySelector('dialog[open]') ||
		  (event.target instanceof HTMLElement && event.target.matches('input, textarea, select, [contenteditable="true"]'))) {
		return;
	  }
	  if (['ArrowLeft', 'ArrowRight', 'a', 'A', 'd', 'D'].includes(event.key)) {
		event.preventDefault();
	  }
	  handleKeyChange(event, true);
	  if (event.key === ' ' && game.state !== 'playing') {
		event.preventDefault();
		startGame();
	  }
	});

	document.addEventListener('keyup', (event) => {
	  handleKeyChange(event, false);
	});

	window.addEventListener('blur', clearMovementInput);

	restartBtn.addEventListener('click', () => {
	  startGame();
	});

	const fullscreenBtn = document.getElementById('fullscreenBtn');
	const gameArea = document.querySelector('.game-area');

	function updateFullscreenButton() {
	  const isFullscreen = document.fullscreenElement === gameArea ||
		gameArea.classList.contains('fullscreen-fallback');
	  fullscreenBtn.textContent = isFullscreen ? 'Exit Fullscreen' : 'Fullscreen';
	}

	fullscreenBtn.addEventListener('click', async () => {
	  if (gameArea.classList.contains('fullscreen-fallback')) {
		gameArea.classList.remove('fullscreen-fallback');
		updateFullscreenButton();
		return;
	  }

	  try {
		if (document.fullscreenElement) {
		  await document.exitFullscreen();
		} else if (gameArea.requestFullscreen) {
		  await gameArea.requestFullscreen();
		} else {
		  gameArea.classList.add('fullscreen-fallback');
		}
	  } catch (error) {
		console.error('Unable to toggle fullscreen:', error);
		if (!document.fullscreenElement) {
		  gameArea.classList.add('fullscreen-fallback');
		}
	  }
	  updateFullscreenButton();
	});

	document.addEventListener('fullscreenchange', updateFullscreenButton);
	document.addEventListener('keydown', (event) => {
	  if (event.key === 'Escape' && gameArea.classList.contains('fullscreen-fallback')) {
		gameArea.classList.remove('fullscreen-fallback');
		updateFullscreenButton();
	  }
	});

	bestEl.textContent = String(game.best);
	resetGame();
	const leftBtn = document.getElementById('leftBtn');
const rightBtn = document.getElementById('rightBtn');

	function bindMovementButton(button, direction) {
	  button.addEventListener('pointerdown', (event) => {
	    event.preventDefault();
	    button.setPointerCapture(event.pointerId);
	    activePointerDirections.set(event.pointerId, direction);
	    movementSources[direction].add(`pointer:${event.pointerId}`);
	    updateMovementKeys();
	  });

	  button.addEventListener('lostpointercapture', (event) => {
	    releasePointerMovement(event);
	  });
	}

	function releasePointerMovement(event) {
	  const direction = activePointerDirections.get(event.pointerId);
	  if (!direction) return;

	  activePointerDirections.delete(event.pointerId);
	  movementSources[direction].delete(`pointer:${event.pointerId}`);
	  updateMovementKeys();
	}

	bindMovementButton(leftBtn, 'left');
	bindMovementButton(rightBtn, 'right');
	window.addEventListener('pointerup', releasePointerMovement);
	window.addEventListener('pointercancel', releasePointerMovement);
	render();
	function showAlertList() {
	// This is your "alert" list (an array of items)
	const alertList = ["To move on computer: A/D or ←/→", "To move on phone/tablet: ◀ / ▶", "Objective: Collect stars and super stars (super stars last 10 seconds)","Avoid meteors"];
	
	// .join("\n") puts each item on a new line in the popup box
	alert(alertList.join("\n"));
	}
window.addEventListener('scroll', () => {
  const topbar = document.querySelector('.topbar');
  if (window.scrollY > 50) {
    topbar.classList.add('scrolled');
  } else {
    topbar.classList.remove('scrolled');
  }
});
function toggleMenu() {
  const menu = document.getElementById('menu');
  setMenuOpen(menu.hidden);
}

function setMenuOpen(isOpen) {
  const menu = document.getElementById('menu');
  const toggle = document.getElementById('menuToggleButton');
  menu.hidden = !isOpen;
  toggle.classList.toggle('change', isOpen);
  toggle.setAttribute('aria-expanded', String(isOpen));
  toggle.setAttribute('aria-label', isOpen ? 'Close menu' : 'Open menu');
}
document.getElementById('menuToggleButton').addEventListener('click', toggleMenu);

const musicToggleButton = document.getElementById('musicToggleButton');
musicToggleButton.textContent = musicEnabled ? 'Music: On' : 'Music: Off';
musicToggleButton.setAttribute('aria-pressed', String(musicEnabled));
musicToggleButton.addEventListener('click', () => {
  setMenuOpen(true);
  setMusicEnabled(!musicEnabled);
});

function toggleForm() {
  const form = document.getElementById('contactForm');
  setFormOpen(form.hidden);
}

function setFormOpen(isOpen) {
  const form = document.getElementById('contactForm');
  const toggle = document.getElementById('formToggleButton');
  form.hidden = !isOpen;
  toggle.classList.toggle('change', isOpen);
  toggle.setAttribute('aria-expanded', String(isOpen));
  toggle.setAttribute('aria-label', isOpen ? 'Close form' : 'Open form');
}
document.getElementById('formToggleButton').addEventListener('click', toggleForm);


const SUPABASE_URL = 'https://amfiriehsxnkchazvhmg.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_Bhb4irM18y36q4hF2CQsAg_HsaTwQXZ';
const LOCAL_AUTH_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const AUTH_REDIRECT_URL = LOCAL_AUTH_HOSTS.has(window.location.hostname)
  ? new URL(window.location.pathname, window.location.origin).href
  : 'https://superstardash.netlify.app/';
const SESSION_STORAGE_KEY = 'starDashAuthSession';
const PENDING_OAUTH_LINK_KEY = 'starDashPendingOAuthLink';
const COMMUNITY_SETUP_MESSAGE = 'Community features need setup: run the latest supabase-community.sql in your Supabase SQL Editor.';
const PROFILE_PHOTOS_BUCKET = 'profile-photos';
const MAX_PROFILE_PHOTO_SIZE = 2 * 1024 * 1024;
const CHAT_IMAGES_BUCKET = 'chat-images';
const MAX_CHAT_IMAGE_SIZE = 2 * 1024 * 1024;
const CHAT_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp','image/gif']);
const DIRECT_MESSAGE_IMAGES_BUCKET = 'direct-message-images';
const MAX_DIRECT_MESSAGE_LENGTH = 1000;
const ACTIVE_PRESENCE_WINDOW_MS = 5 * 60 * 1000;
const profileDialog = document.getElementById('profileDialog');
const playerProfileDialog = document.getElementById('playerProfileDialog');
const profileButton = document.getElementById('profileButton');
const profilePasswordResetButton = document.getElementById('profilePasswordResetButton');
const profileStatus = document.getElementById('profileStatus');
const signedOutProfile = document.getElementById('signedOutProfile');
const signedInProfile = document.getElementById('signedInProfile');
const authForm = document.getElementById('authForm');
const oauthSignInOptions = document.getElementById('oauthSignInOptions');
const githubSignInButton = document.getElementById('githubSignInButton');
const linkGithubButton = document.getElementById('linkGithubButton');
const authModeButtons = document.getElementById('authModeButtons');
const displayNameField = document.getElementById('displayNameField');
const displayNameInput = document.getElementById('displayNameInput');
const emailInput = document.getElementById('emailInput');
const passwordInput = document.getElementById('passwordInput');
const forgotPasswordButton = document.getElementById('forgotPasswordButton');
const passwordResetForm = document.getElementById('passwordResetForm');
const newPasswordInput = document.getElementById('newPasswordInput');
const confirmPasswordInput = document.getElementById('confirmPasswordInput');
const passwordResetSubmitButton = document.getElementById('passwordResetSubmitButton');
const profileDisplayName = document.getElementById('profileDisplayName');
const profileEmail = document.getElementById('profileEmail');
const profileNameForm = document.getElementById('profileNameForm');
const profileNameInput = document.getElementById('profileNameInput');
const profileNameSubmitButton = document.getElementById('profileNameSubmitButton');
const profilePictureForm = document.getElementById('profilePictureForm');
const profilePictureInput = document.getElementById('profilePictureInput');
const profilePictureSubmitButton = document.getElementById('profilePictureSubmitButton');
const profileCountryForm = document.getElementById('profileCountryForm');
const profileCountryInput = document.getElementById('profileCountryInput');
const profileCountrySubmitButton = document.getElementById('profileCountrySubmitButton');
const profileAvatar = document.getElementById('profileAvatar');
const profileAvatarFallback = document.getElementById('profileAvatarFallback');
const profilePresence = document.getElementById('profilePresence');
const profileCountryDisplay = document.getElementById('profileCountryDisplay');
const profileTopScore = document.getElementById('profileTopScore');
const authSubmitButton = document.getElementById('authSubmitButton');
const resendConfirmationButton = document.getElementById('resendConfirmationButton');
const signInModeButton = document.getElementById('signInModeButton');
const createModeButton = document.getElementById('createModeButton');
const signOutButton = document.getElementById('signOutButton');
const communityDialog = document.getElementById('communityDialog');
const communityButton = document.getElementById('communityButton');
const communityStatus = document.getElementById('communityStatus');
const chatDeleteConfirm = document.getElementById('chatDeleteConfirm');
const chatDeleteCancelButton = document.getElementById('chatDeleteCancelButton');
const chatDeleteConfirmButton = document.getElementById('chatDeleteConfirmButton');
const leaderboardList = document.getElementById('leaderboardList');
const chatMessages = document.getElementById('chatMessages');
const chatForm = document.getElementById('chatForm');
const chatMessageInput = document.getElementById('chatMessageInput');
const chatImageInput = document.getElementById('chatImageInput');
const chatSendButton = document.getElementById('chatSendButton');
const footerToggleButton = document.getElementById('footerToggleButton');
const communityLoginButton = document.getElementById('communityLoginButton');
const leaderboardPanel = document.getElementById('leaderboardPanel');
const chatPanel = document.getElementById('chatPanel');
const leaderboardTab = document.getElementById('leaderboardTab');
const chatTab = document.getElementById('chatTab');
const playerProfileName = document.getElementById('playerProfileName');
const playerProfileAvatar = document.getElementById('playerProfileAvatar');
const playerProfileAvatarFallback = document.getElementById('playerProfileAvatarFallback');
const playerProfilePresence = document.getElementById('playerProfilePresence');
const playerProfileCountry = document.getElementById('playerProfileCountry');
const playerProfileTopScore = document.getElementById('playerProfileTopScore');
const playerProfileStatus = document.getElementById('playerProfileStatus');
const playerProfileMessageButton = document.getElementById('playerProfileMessageButton');
const directMessagesTab = document.getElementById('directMessagesTab');
const directMessagesPanel = document.getElementById('directMessagesPanel');
const directMessageLoginButton = document.getElementById('directMessageLoginButton');
const directMessageContent = document.getElementById('directMessageContent');
const directMessageConversations = document.getElementById('directMessageConversations');
const directMessageThread = document.getElementById('directMessageThread');
const directMessageRecipient = document.getElementById('directMessageRecipient');
const directMessageList = document.getElementById('directMessageList');
const directMessageForm = document.getElementById('directMessageForm');
const directMessageInput = document.getElementById('directMessageInput');
const directMessageImageInput = document.getElementById('directMessageImageInput');
const directMessageSendButton = document.getElementById('directMessageSendButton');
const communityImageViewer = document.getElementById('communityImageViewer');
const communityImageViewerImage = document.getElementById('communityImageViewerImage');
const closeCommunityImageViewer = document.getElementById('closeCommunityImageViewer');
let authMode = 'sign-in';
let authSession = null;
let chatRefreshTimer = null;
let presenceRefreshTimer = null;
let presenceUpdatePending = false;
let passwordRecoverySession = null;
let pendingChatDeleteButton = null;
let selectedDirectMessageUserId = null;
let selectedDirectMessageName = '';
let directMessageLoadId = 0;
let directMessageImageObserver = null;
const directMessageImageUrls = new Map();

class AuthRequestError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'AuthRequestError';
    this.status = status;
  }
}

async function authRequest(path, { method = 'POST', body, accessToken } = {}) {
  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Accept: 'application/json'
  };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const response = await fetch(`${SUPABASE_URL}/auth/v1${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const responseBody = response.status === 204 ? null : await response.json();

  if (!response.ok) {
    const message = responseBody?.message || responseBody?.msg || responseBody?.error_description || 'Authentication request failed.';
    throw new AuthRequestError(message, response.status);
  }
  return responseBody;
}

async function dataRequest(table, query = '', { method = 'GET', body, prefer } = {}) {
  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Accept: 'application/json'
  };
  if (authSession?.access_token) headers.Authorization = `Bearer ${authSession.access_token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer) headers.Prefer = prefer;

  const suffix = query ? `?${query}` : '';
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}${suffix}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let responseBody = null;
  if (text) {
    try {
      responseBody = JSON.parse(text);
    } catch {
      responseBody = { message: text };
    }
  }
  if (!response.ok) {
    const message = responseBody?.message || responseBody?.details || responseBody?.hint || 'Community request failed.';
    if (response.status === 401) {
      clearAuthSession();
    }
    const error = new Error(message);
    error.code = responseBody?.code;
    throw error;
  }
  return responseBody;
}

async function storageRequest(path, { method = 'POST', body, contentType, upsert = false } = {}) {
  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Accept: 'application/json'
  };
  if (authSession?.access_token) headers.Authorization = `Bearer ${authSession.access_token}`;
  if (contentType) headers['Content-Type'] = contentType;
  if (upsert) headers['x-upsert'] = 'true';

  const response = await fetch(`${SUPABASE_URL}/storage/v1/${path}`, { method, headers, body });
  const text = await response.text();
  let responseBody = null;
  if (text) {
    try {
      responseBody = JSON.parse(text);
    } catch {
      responseBody = { message: text };
    }
  }
  if (!response.ok) {
    if (response.status === 401) clearAuthSession();
    throw new Error(responseBody?.message || responseBody?.error || 'Profile picture request failed.');
  }
  return responseBody;
}

function communityErrorMessage(error) {
  const message = error.message || 'Community request failed.';
  const missingTable = /could not find the table|schema cache|relation .* does not exist/i.test(message);
  const missingBucket = /bucket not found/i.test(message);
  const missingMessagePermission = /permission denied for table (?:chat_messages|direct_messages)/i.test(message);
  return missingTable || missingBucket || missingMessagePermission
    ? `${COMMUNITY_SETUP_MESSAGE} ${message}`
    : message;
}

function getDisplayName(user = authSession?.user) {
  const displayName = user?.user_metadata?.display_name || user?.user_metadata?.name;
  return String(displayName || user?.email?.split('@')[0] || 'Player').trim().slice(0, 40) || 'Player';
}

function getPlayerInitials(name) {
  return String(name || 'Player')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('') || '?';
}

function playerPresenceText(lastSeenAt) {
  const timestamp = Date.parse(lastSeenAt);
  if (!Number.isFinite(timestamp)) return 'Activity unknown';
  const elapsed = Date.now() - timestamp;
  if (elapsed >= 0 && elapsed < ACTIVE_PRESENCE_WINDOW_MS) return 'Active';
  const presentDate = new Date(timestamp);
  const time = presentDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const date = presentDate.toLocaleDateString();
  return `Last present at ${time} · ${date}`;
}

function formatMessageTimestamp(timestamp) {
  const messageDate = new Date(timestamp);
  const today = new Date();
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  const ageInDays = (
    Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) -
    Date.UTC(messageDate.getFullYear(), messageDate.getMonth(), messageDate.getDate())
  ) / 86400000;
  const isSameDate = (first, second) =>
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate();
  const day = ageInDays > 7
    ? messageDate.toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit' })
    : isSameDate(messageDate, today)
      ? 'Today'
      : ageInDays === 1
        ? 'Yesterday'
      : isSameDate(messageDate, tomorrow)
        ? 'Tomorrow'
        : messageDate.toLocaleDateString([], { weekday: 'long' });
  const time = messageDate.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return `${day}, ${time}`;
}

function openCommunityImage(image) {
  const imageSource = image.currentSrc || image.src;
  if (!imageSource || communityImageViewer.open) return;
  communityImageViewerImage.src = imageSource;
  communityImageViewerImage.alt = image.alt;
  communityImageViewer.showModal();
}

function makeCommunityImageInteractive(image) {
  image.tabIndex = 0;
  image.setAttribute('role', 'button');
  image.setAttribute('aria-label', `${image.alt}. Enlarge image`);
}

function handleCommunityImageKeydown(event) {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  if (!event.target.matches('img.chat-image, img.direct-message-image')) return;
  event.preventDefault();
  openCommunityImage(event.target);
}

function encodeStoragePath(path) {
  return path.split('/').map(encodeURIComponent).join('/');
}

function clearProfileAvatar(image, fallback) {
  if (image.dataset.objectUrl) {
    URL.revokeObjectURL(image.dataset.objectUrl);
    delete image.dataset.objectUrl;
  }
  image.dataset.requestId = String(Number(image.dataset.requestId || 0) + 1);
  image.removeAttribute('src');
  image.hidden = true;
  fallback.hidden = false;
  fallback.textContent = '';
}

async function loadProfileAvatar(image, fallback, path, displayName) {
  clearProfileAvatar(image, fallback);
  const requestId = image.dataset.requestId;
  fallback.textContent = getPlayerInitials(displayName);
  if (!path) return;

  const response = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${PROFILE_PHOTOS_BUCKET}/${encodeStoragePath(path)}`,
    {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${authSession.access_token}`
      }
    }
  );
  if (!response.ok) {
    if (response.status === 401) clearAuthSession();
    const text = await response.text();
    let responseBody = null;
    try {
      responseBody = JSON.parse(text);
    } catch {
      responseBody = { message: text };
    }
    throw new Error(responseBody?.message || 'Unable to load profile picture.');
  }

  const objectUrl = URL.createObjectURL(await response.blob());
  if (image.dataset.requestId !== requestId) {
    URL.revokeObjectURL(objectUrl);
    return;
  }
  image.src = objectUrl;
  image.dataset.objectUrl = objectUrl;
  image.hidden = false;
  fallback.hidden = true;
}

function reportProfileRequestError(context, error) {
  const message = `${context}: ${communityErrorMessage(error)}`;
  if (profileDialog.open) profileStatus.textContent = message;
  else console.error(message);
}

async function syncPlayerPresence() {
  if (!authSession?.user || presenceUpdatePending) return;
  presenceUpdatePending = true;
  try {
    const userId = authSession.user.id;
    const now = new Date().toISOString();
    await dataRequest('player_profiles', 'on_conflict=user_id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: { user_id: userId, display_name: getDisplayName(), last_seen_at: now }
    });
    if (profileDialog.open) profilePresence.textContent = 'Active';
  } catch (error) {
    reportProfileRequestError('Unable to update profile activity', error);
  } finally {
    presenceUpdatePending = false;
  }
}

function startPresenceTracking() {
  if (presenceRefreshTimer) clearInterval(presenceRefreshTimer);
  presenceRefreshTimer = null;
  if (!authSession?.user) return;
  syncPlayerPresence();
  presenceRefreshTimer = setInterval(() => {
    if (document.visibilityState === 'visible') syncPlayerPresence();
  }, 60 * 1000);
}

async function loadOwnPlayerProfile() {
  if (!authSession?.user) return;
  profileStatus.textContent = 'Loading your profile…';
  try {
    const userId = encodeURIComponent(authSession.user.id);
    const [profiles, scores] = await Promise.all([
      dataRequest('player_profiles', `user_id=eq.${userId}&select=country,avatar_path,last_seen_at`),
      dataRequest('player_scores', `user_id=eq.${userId}&select=best_score`)
    ]);
    const profile = profiles[0] || {};
    const score = scores[0];
    const displayName = getDisplayName();
    profileCountryInput.value = profile.country || '';
    profileCountryDisplay.textContent = profile.country || 'Not set';
    profileTopScore.textContent = String(score?.best_score || 0);
    profilePresence.textContent = playerPresenceText(profile.last_seen_at);
    await loadProfileAvatar(profileAvatar, profileAvatarFallback, profile.avatar_path, displayName);
    profileStatus.textContent = 'Your profile is up to date.';
  } catch (error) {
    profileStatus.textContent = communityErrorMessage(error);
  }
}

async function openPlayerProfile(userId) {
  if (!authSession?.user) {
    showSignInForm('Sign in to view player profiles.');
    profileDialog.showModal();
    return;
  }

  playerProfileDialog.showModal();
  playerProfileStatus.textContent = 'Loading star sailor profile…';
  playerProfileName.textContent = '';
  playerProfilePresence.textContent = '';
  playerProfileCountry.textContent = 'Not set';
  playerProfileTopScore.textContent = '0';
  playerProfileMessageButton.hidden = true;
  playerProfileMessageButton.dataset.playerId = userId;
  try {
    const encodedUserId = encodeURIComponent(userId);
    const [profiles, scores] = await Promise.all([
      dataRequest('player_profiles', `user_id=eq.${encodedUserId}&select=display_name,country,avatar_path,last_seen_at`),
      dataRequest('player_scores', `user_id=eq.${encodedUserId}&select=display_name,best_score`)
    ]);
    const profile = profiles[0];
    const score = scores[0];
    if (!profile && !score) {
      playerProfileStatus.textContent = "This star sailor's profile is unavailable.";
      return;
    }

    const displayName = profile?.display_name || score?.display_name || 'Player';
    playerProfileName.textContent = displayName;
    playerProfilePresence.textContent = playerPresenceText(profile?.last_seen_at);
    playerProfileCountry.textContent = profile?.country || 'Not set';
    playerProfileTopScore.textContent = String(score?.best_score || 0);
    playerProfileMessageButton.hidden = userId === authSession.user.id;
    await loadProfileAvatar(
      playerProfileAvatar,
      playerProfileAvatarFallback,
      profile?.avatar_path,
      displayName
    );
    playerProfileStatus.textContent = '';
  } catch (error) {
    playerProfileStatus.textContent = communityErrorMessage(error);
  }
}

async function publishBestScore(score) {
  if (!authSession?.user || !Number.isInteger(score) || score <= 0) return;
  const bestScore = Math.min(score, 2147483647);
  try {
    await dataRequest('player_scores', 'on_conflict=user_id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: {
        user_id: authSession.user.id,
        display_name: getDisplayName(),
        best_score: bestScore,
        updated_at: new Date().toISOString()
      }
    });
  } catch (error) {
    const message = communityErrorMessage(error);
    if (communityDialog.open) communityStatus.textContent = message;
    else console.error(message);
  }
}

async function loadLeaderboard() {
  leaderboardList.replaceChildren();
  communityStatus.textContent = 'Loading leaderboard…';
  try {
    const rows = await dataRequest(
      'player_scores',
      'select=user_id,display_name,best_score&order=best_score.desc,updated_at.asc&limit=20'
    );
    if (!rows.length) {
      communityStatus.textContent = 'No scores yet. Sign in and set a high score to be the first!';
      return;
    }
    rows.forEach((row, index) => {
      const item = document.createElement('li');
      item.className = 'leaderboard-entry';
      const rank = document.createElement('span');
      rank.className = 'leaderboard-rank';
      rank.textContent = `#${index + 1}`;
      const name = document.createElement('button');
      name.type = 'button';
      name.className = 'leaderboard-name player-profile-link';
      name.dataset.playerId = row.user_id;
      name.textContent = row.display_name;
      const score = document.createElement('strong');
      score.className = 'leaderboard-score';
      score.textContent = `${row.best_score} ⭐`;
      item.append(rank, name, score);
      leaderboardList.append(item);
    });
    communityStatus.textContent = 'Top 20 star sailor scores';
  } catch (error) {
    communityStatus.textContent = communityErrorMessage(error);
  }
}

function updateChatAccess() {
  const signedIn = Boolean(authSession?.user);
  communityLoginButton.hidden = signedIn;
  chatForm.hidden = !signedIn;
  updateDirectMessageAccess();
}

function updateDirectMessageAccess() {
  const signedIn = Boolean(authSession?.user);
  directMessageLoginButton.hidden = signedIn;
  directMessageContent.hidden = !signedIn;
  if (!signedIn) {
    directMessageLoadId += 1;
    clearDirectMessageImageUrls();
    selectedDirectMessageUserId = null;
    selectedDirectMessageName = '';
    directMessageConversations.replaceChildren();
    directMessageList.replaceChildren();
    directMessageThread.hidden = true;
    directMessageRecipient.textContent = '';
  }
}

function getChatUserHue(userId) {
  let hash = 2166136261;
  for (let index = 0; index < userId.length; index += 1) {
    hash = Math.imul(hash ^ userId.charCodeAt(index), 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  hash = Math.imul(hash, 0x846ca68b);
  hash ^= hash >>> 16;
  const wheelPosition = (hash >>> 0) / 4294967296 * 290;
  return (wheelPosition < 190 ? wheelPosition : wheelPosition + 70).toFixed(2);
}

async function loadChatMessages({ forceBottom = false } = {}) {
  try {
    const rows = await dataRequest(
      'chat_messages',
      'select=id,user_id,display_name,message,image_path,created_at&order=created_at.desc&limit=50'
    );
    const previousScrollTop = chatMessages.scrollTop;
    const orderedRows = rows.slice().reverse();
    const currentMessages = Array.from(
      chatMessages.querySelectorAll('.chat-entry'),
      (item) => ({
        id: item.dataset.messageId,
        displayName: item.dataset.displayName,
        imagePath: item.dataset.imagePath || null
      })
    );
    if (
      orderedRows.length === currentMessages.length &&
      orderedRows.every((row, index) =>
        String(row.id) === currentMessages[index].id &&
        row.display_name === currentMessages[index].displayName &&
        (row.image_path || null) === currentMessages[index].imagePath
      )
    ) {
      communityStatus.textContent = '';
      return;
    }

    chatMessages.replaceChildren();
    if (!orderedRows.length) {
      const empty = document.createElement('li');
      empty.className = 'profile-note';
      empty.textContent = 'No messages yet. Start the conversation!';
      chatMessages.append(empty);
      communityStatus.textContent = '';
      return;
    }
    orderedRows.forEach((row) => {
      const item = document.createElement('li');
      const isOwnMessage = authSession?.user?.id === row.user_id;
      item.className = `chat-entry ${isOwnMessage ? 'chat-entry--own' : 'chat-entry--other'}`;
      item.dataset.messageId = String(row.id);
      item.dataset.displayName = row.display_name;
      item.dataset.imagePath = row.image_path || '';
      item.style.setProperty('--chat-user-hue', getChatUserHue(row.user_id));
      const bubble = document.createElement('div');
      bubble.className = 'chat-bubble';
      const meta = document.createElement('div');
      meta.className = 'chat-meta';
      const author = document.createElement('button');
      author.type = 'button';
      author.className = 'chat-author player-profile-link';
      author.dataset.playerId = row.user_id;
      author.textContent = row.display_name;
      if (!isOwnMessage) meta.append(author);
      const timestamp = document.createElement('time');
      timestamp.className = 'chat-time';
      timestamp.dateTime = row.created_at;
      timestamp.textContent = formatMessageTimestamp(row.created_at);
      meta.append(timestamp);
      bubble.append(meta);
      if (row.image_path) {
        const image = document.createElement('img');
        image.className = 'chat-image';
        image.src = `${SUPABASE_URL}/storage/v1/object/public/${CHAT_IMAGES_BUCKET}/${encodeStoragePath(row.image_path)}`;
        image.alt = `Image shared by ${row.display_name}`;
        image.loading = 'lazy';
        image.decoding = 'async';
        makeCommunityImageInteractive(image);
        image.addEventListener('error', () => {
          const unavailable = document.createElement('span');
          unavailable.className = 'chat-image-error';
          unavailable.textContent = 'Image unavailable';
          image.replaceWith(unavailable);
        }, { once: true });
        bubble.append(image);
      }
      if (row.message) {
        const message = document.createElement('p');
        message.className = 'chat-message';
        message.textContent = row.message;
        bubble.append(message);
      }
      item.append(bubble);
      if (isOwnMessage) {
        const deleteButton = document.createElement('button');
        deleteButton.className = 'chat-delete-button';
        deleteButton.type = 'button';
        deleteButton.dataset.deleteId = row.id;
        deleteButton.dataset.imagePath = row.image_path || '';
        deleteButton.textContent = '×';
        deleteButton.setAttribute('aria-label', 'Delete your message');
        deleteButton.title = 'Delete message';
        item.append(deleteButton);
      } else if (authSession?.user) {
        const report = document.createElement('button');
        report.className = 'chat-report-button';
        report.type = 'button';
        report.dataset.reportId = row.id;
        report.textContent = 'Report';
        report.setAttribute('aria-label', `Report message from ${row.display_name}`);
        item.append(report);
      }
      chatMessages.append(item);
    });
    if (forceBottom) {
      chatMessages.scrollTop = chatMessages.scrollHeight;
    } else {
      chatMessages.scrollTop = previousScrollTop;
    }
    communityStatus.textContent = '';
  } catch (error) {
    communityStatus.textContent = communityErrorMessage(error);
  }
}

function selectCommunityTab(tab) {
  const showingChat = tab === 'chat';
  const showingDirectMessages = tab === 'messages';
  leaderboardPanel.hidden = showingChat || showingDirectMessages;
  chatPanel.hidden = !showingChat;
  directMessagesPanel.hidden = !showingDirectMessages;
  leaderboardTab.classList.toggle('active', !showingChat && !showingDirectMessages);
  chatTab.classList.toggle('active', showingChat);
  directMessagesTab.classList.toggle('active', showingDirectMessages);
  leaderboardTab.setAttribute('aria-pressed', String(!showingChat && !showingDirectMessages));
  chatTab.setAttribute('aria-pressed', String(showingChat));
  directMessagesTab.setAttribute('aria-pressed', String(showingDirectMessages));
  if (showingChat) {
    updateChatAccess();
    loadChatMessages({ forceBottom: true });
  } else if (showingDirectMessages) {
    updateDirectMessageAccess();
    communityStatus.textContent = '';
    if (authSession?.user) loadDirectMessages();
  } else {
    loadLeaderboard();
  }
}

async function loadDirectMessages() {
  if (!authSession?.user) return;
  const loadId = ++directMessageLoadId;
  const userId = authSession.user.id;
  try {
    const messages = await dataRequest(
      'direct_messages',
      `select=id,sender_id,recipient_id,message,image_path,created_at,read_at&or=(sender_id.eq.${encodeURIComponent(userId)},recipient_id.eq.${encodeURIComponent(userId)})&order=created_at.desc&limit=200`
    );
    if (loadId !== directMessageLoadId || authSession?.user?.id !== userId) return;
    const peers = new Map();
    messages.forEach((message) => {
      const peerId = message.sender_id === userId ? message.recipient_id : message.sender_id;
      if (!peers.has(peerId)) peers.set(peerId, message);
    });

    const peerIds = Array.from(peers.keys());
    const profiles = peerIds.length
      ? await dataRequest(
        'player_profiles',
        `user_id=in.(${peerIds.map(encodeURIComponent).join(',')})&select=user_id,display_name`
      )
      : [];
    if (loadId !== directMessageLoadId || authSession?.user?.id !== userId) return;
    const names = new Map(profiles.map((profile) => [profile.user_id, profile.display_name]));
    if (selectedDirectMessageUserId && !peers.has(selectedDirectMessageUserId)) {
      peers.set(selectedDirectMessageUserId, null);
      names.set(selectedDirectMessageUserId, selectedDirectMessageName || 'Player');
    }

    directMessageConversations.replaceChildren();
    const sortedPeers = Array.from(peers.entries()).sort(([, first], [, second]) => {
      if (!first) return 1;
      if (!second) return -1;
      return Date.parse(second.created_at) - Date.parse(first.created_at);
    });
    if (!sortedPeers.length) {
      const empty = document.createElement('li');
      empty.className = 'profile-note';
      empty.textContent = 'No direct messages yet. Open a player profile to start a conversation.';
      directMessageConversations.append(empty);
    }
    sortedPeers.forEach(([peerId, latestMessage]) => {
      const name = names.get(peerId) ||
        (peerId === selectedDirectMessageUserId ? selectedDirectMessageName : '') ||
        'Player';
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'direct-message-conversation';
      button.dataset.playerId = peerId;
      button.setAttribute('aria-current', String(peerId === selectedDirectMessageUserId));
      const title = document.createElement('strong');
      title.textContent = name;
      const preview = document.createElement('span');
      preview.textContent = latestMessage
        ? `${latestMessage.sender_id === userId ? 'You: ' : ''}${latestMessage.message || (latestMessage.image_path ? 'Image' : '')}`
        : 'Start a conversation';
      button.append(title, preview);
      const item = document.createElement('li');
      item.append(button);
      directMessageConversations.append(item);
    });

    if (!selectedDirectMessageUserId) {
      directMessageThread.hidden = true;
      return;
    }
    selectedDirectMessageName = names.get(selectedDirectMessageUserId) || selectedDirectMessageName || 'Player';
    directMessageRecipient.textContent = selectedDirectMessageName;
    directMessageThread.hidden = false;
    const peerId = selectedDirectMessageUserId;
    await dataRequest(
      'direct_messages',
      `sender_id=eq.${encodeURIComponent(peerId)}&recipient_id=eq.${encodeURIComponent(userId)}&read_at=is.null`,
      {
        method: 'PATCH',
        prefer: 'return=minimal',
        body: { read_at: new Date().toISOString() }
      }
    );
    if (loadId !== directMessageLoadId || authSession?.user?.id !== userId) return;
    const thread = await dataRequest(
      'direct_messages',
      `select=id,sender_id,recipient_id,message,image_path,created_at,read_at&or=(and(sender_id.eq.${encodeURIComponent(userId)},recipient_id.eq.${encodeURIComponent(peerId)}),and(sender_id.eq.${encodeURIComponent(peerId)},recipient_id.eq.${encodeURIComponent(userId)}))&order=created_at.desc&limit=200`
    );
    if (loadId !== directMessageLoadId || authSession?.user?.id !== userId) return;
    const orderedThread = thread.reverse();
    const currentEntries = Array.from(directMessageList.querySelectorAll('.direct-message-entry'));
    if (
      (orderedThread.length === 0 &&
        currentEntries.length === 0 &&
        directMessageList.firstElementChild?.classList.contains('profile-note')) ||
      (orderedThread.length > 0 &&
        orderedThread.length === currentEntries.length &&
        orderedThread.every((message, index) =>
          String(message.id) === currentEntries[index].dataset.messageId &&
          message.message === currentEntries[index].dataset.message &&
          (message.image_path || '') === currentEntries[index].dataset.imagePath &&
          (message.read_at || '') === currentEntries[index].dataset.readAt
        ))
    ) return;

    clearDirectMessageImageUrls();
    directMessageList.replaceChildren();
    if (!orderedThread.length) {
      const empty = document.createElement('li');
      empty.className = 'profile-note';
      empty.textContent = 'Start your conversation with a message.';
      directMessageList.append(empty);
    }
    orderedThread.forEach((message) => {
      const item = document.createElement('li');
      item.className = `direct-message-entry ${message.sender_id === userId ? 'direct-message-entry--own' : ''}`;
      item.dataset.messageId = String(message.id);
      item.dataset.message = message.message;
      item.dataset.imagePath = message.image_path || '';
      item.dataset.readAt = message.read_at || '';
      const bubble = document.createElement('div');
      bubble.className = 'direct-message-bubble';
      if (message.image_path) {
        const image = document.createElement('img');
        image.className = 'direct-message-image';
        image.alt = `Image shared by ${message.sender_id === userId ? 'you' : selectedDirectMessageName}`;
        image.loading = 'lazy';
        image.decoding = 'async';
        makeCommunityImageInteractive(image);
        image.dataset.storagePath = message.image_path;
        image.dataset.loadId = String(loadId);
        bubble.append(image);
        if (directMessageImageObserver) directMessageImageObserver.observe(image);
        else {
          loadDirectMessageImage(image, message.image_path, loadId)
            .catch(() => showDirectMessageImageError(image));
        }
      }
      if (message.message) {
        const text = document.createElement('p');
        text.className = 'direct-message-text';
        text.textContent = message.message;
        bubble.append(text);
      }
      const timestamp = document.createElement('time');
      timestamp.dateTime = message.created_at;
      timestamp.textContent = formatMessageTimestamp(message.created_at);
      item.append(bubble, timestamp);
      if (message.sender_id === userId) {
        const readReceipt = document.createElement('span');
        readReceipt.className = 'direct-message-read-status';
        readReceipt.textContent = message.read_at ? 'Read' : 'Sent';
        item.append(readReceipt);
        const deleteButton = document.createElement('button');
        deleteButton.className = 'chat-delete-button';
        deleteButton.type = 'button';
        deleteButton.dataset.deleteId = message.id;
        deleteButton.dataset.deleteType = 'direct-message';
        deleteButton.dataset.imagePath = message.image_path || '';
        deleteButton.textContent = '×';
        deleteButton.setAttribute('aria-label', 'Delete your direct message');
        deleteButton.title = 'Delete direct message';
        item.append(deleteButton);
      }
      directMessageList.append(item);
    });
    directMessageList.scrollTop = directMessageList.scrollHeight;
  } catch (error) {
    if (loadId === directMessageLoadId && authSession?.user?.id === userId) {
      communityStatus.textContent = communityErrorMessage(error);
    }
  }
}

function openDirectMessage(userId, displayName) {
  if (!authSession?.user || userId === authSession.user.id) return;
  selectedDirectMessageUserId = userId;
  selectedDirectMessageName = displayName || 'Player';
  playerProfileDialog.close();
  if (!communityDialog.open) communityDialog.showModal();
  selectCommunityTab('messages');
}

async function loadDirectMessageImage(image, path, loadId) {
  let objectUrl = directMessageImageUrls.get(path);
  if (!objectUrl) {
    const response = await fetch(
      `${SUPABASE_URL}/storage/v1/object/${DIRECT_MESSAGE_IMAGES_BUCKET}/${encodeStoragePath(path)}`,
      {
        headers: {
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: `Bearer ${authSession.access_token}`
        }
      }
    );
    if (!response.ok) {
      if (response.status === 401) clearAuthSession();
      const text = await response.text();
      let responseBody = null;
      try {
        responseBody = JSON.parse(text);
      } catch {
        responseBody = { message: text };
      }
      throw new Error(responseBody?.message || 'Unable to load direct message image.');
    }
    objectUrl = URL.createObjectURL(await response.blob());
    if (!image.isConnected || loadId !== directMessageLoadId) {
      URL.revokeObjectURL(objectUrl);
      return;
    }
    directMessageImageUrls.set(path, objectUrl);
  }
  if (!image.isConnected || loadId !== directMessageLoadId) return;
  image.dataset.objectUrl = objectUrl;
  image.src = objectUrl;
}

function showDirectMessageImageError(image) {
  if (!image.isConnected) return;
  const unavailable = document.createElement('span');
  unavailable.className = 'chat-image-error';
  unavailable.textContent = 'Image unavailable';
  image.replaceWith(unavailable);
}

function clearDirectMessageImageUrls() {
  directMessageList.querySelectorAll('.direct-message-image').forEach((image) => {
    directMessageImageObserver?.unobserve(image);
  });
  directMessageImageUrls.forEach((url) => URL.revokeObjectURL(url));
  directMessageImageUrls.clear();
}

if ('IntersectionObserver' in window) {
  directMessageImageObserver = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      const image = entry.target;
      if (entry.isIntersecting) {
        if (image.dataset.loaded === 'true') return;
        directMessageImageObserver.unobserve(image);
        loadDirectMessageImage(image, image.dataset.storagePath, Number(image.dataset.loadId))
          .then(() => {
            if (!image.isConnected || !image.src) return;
            image.dataset.loaded = 'true';
            directMessageImageObserver.observe(image);
          })
          .catch(() => showDirectMessageImageError(image));
      } else if (image.dataset.loaded === 'true') {
        const path = image.dataset.storagePath;
        const objectUrl = image.dataset.objectUrl;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        directMessageImageUrls.delete(path);
        image.removeAttribute('src');
        delete image.dataset.objectUrl;
        delete image.dataset.loaded;
      }
    });
  }, { root: directMessageList, rootMargin: '100px' });
}

function saveAuthSession(session) {
  authSession = session;
  localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  renderProfile();
  updateChatAccess();
  startPresenceTracking();
}

function clearAuthSession(statusMessage) {
  localStorage.removeItem(SESSION_STORAGE_KEY);
  authSession = null;
  passwordRecoverySession = null;
  if (presenceRefreshTimer) clearInterval(presenceRefreshTimer);
  presenceRefreshTimer = null;
  clearProfileAvatar(profileAvatar, profileAvatarFallback);
  clearProfileAvatar(playerProfileAvatar, playerProfileAvatarFallback);
  renderProfile();
  updateChatAccess();
  if (statusMessage) profileStatus.textContent = statusMessage;
}

function getJwtExpiration(accessToken) {
  try {
    const encodedPayload = accessToken.split('.')[1];
    if (!encodedPayload) return null;
    const payload = JSON.parse(atob(encodedPayload.replace(/-/g, '+').replace(/_/g, '/')));
    return Number.isInteger(payload.exp) ? payload.exp : null;
  } catch {
    return null;
  }
}

function renderProfile() {
  const isSignedIn = Boolean(authSession?.user);
  signedOutProfile.hidden = isSignedIn;
  signedInProfile.hidden = !isSignedIn;
  profileButton.textContent = isSignedIn ? 'Profile' : 'Log in';
  updateChatAccess();

  if (isSignedIn) {
    const user = authSession.user;
    const linkedProviders = new Set((user.identities || []).map((identity) => identity.provider));
    const displayName = getDisplayName(user);
    profileDisplayName.textContent = displayName;
    profileEmail.textContent = user.email || '';
    profileNameInput.value = displayName;
    profileAvatarFallback.textContent = getPlayerInitials(displayName);
    linkGithubButton.disabled = linkedProviders.has('github');
    linkGithubButton.textContent = linkedProviders.has('github') ? 'GitHub linked' : 'Link GitHub';
  }
}

function setAuthMode(mode) {
  authMode = mode;
  const creatingAccount = mode === 'sign-up';
  resendConfirmationButton.hidden = true;
  forgotPasswordButton.hidden = creatingAccount;
  displayNameField.hidden = !creatingAccount;
  displayNameInput.required = creatingAccount;
  passwordInput.autocomplete = creatingAccount ? 'new-password' : 'current-password';
  authSubmitButton.textContent = creatingAccount ? 'Create account' : 'Sign in';
  signInModeButton.classList.toggle('active', !creatingAccount);
  createModeButton.classList.toggle('active', creatingAccount);
  signInModeButton.setAttribute('aria-pressed', String(!creatingAccount));
  createModeButton.setAttribute('aria-pressed', String(creatingAccount));
  profileStatus.textContent = creatingAccount
    ? 'Create an account to save your profile. You will then get a confirmation email to verify your account.'
    : 'Sign in to view your profile.';
}

function showSignInForm(statusMessage) {
  passwordRecoverySession = null;
  authModeButtons.hidden = false;
  authForm.hidden = false;
  oauthSignInOptions.hidden = false;
  forgotPasswordButton.hidden = false;
  passwordResetForm.hidden = true;
  passwordResetForm.reset();
  setAuthMode('sign-in');
  if (statusMessage) profileStatus.textContent = statusMessage;
}

function showPasswordResetForm(session) {
  passwordRecoverySession = session;
  authModeButtons.hidden = true;
  authForm.hidden = true;
  oauthSignInOptions.hidden = true;
  forgotPasswordButton.hidden = true;
  resendConfirmationButton.hidden = true;
  passwordResetForm.hidden = false;
  signedOutProfile.hidden = false;
  signedInProfile.hidden = true;
  profileStatus.textContent = 'Choose a new password for your account.';
  if (!profileDialog.open) profileDialog.showModal();
}

async function refreshAuthSession(refreshToken) {
  const session = await authRequest('/token?grant_type=refresh_token', {
    body: { refresh_token: refreshToken }
  });
  return {
    ...session,
    refresh_token: session.refresh_token || refreshToken,
    expires_at: Math.floor(Date.now() / 1000) + session.expires_in
  };
}

async function requestPasswordReset(email, button) {
  button.disabled = true;
  profileStatus.textContent = 'Requesting a password reset link…';
  try {
    await authRequest(`/recover?redirect_to=${encodeURIComponent(AUTH_REDIRECT_URL)}`, {
      body: { email }
    });
    profileStatus.textContent = 'If an account exists for that email, a password reset link has been sent. Check your inbox and spam folder.';
  } catch (error) {
    profileStatus.textContent = error.message || 'Unable to request a password reset link.';
  } finally {
    button.disabled = false;
  }
}

profileButton.addEventListener('click', () => {
  setMenuOpen(false);
  renderProfile();
  profileDialog.showModal();
  if (authSession?.user) loadOwnPlayerProfile();
});

profilePasswordResetButton.addEventListener('click', () => {
  const email = authSession?.user?.email;
  if (!email) {
    profileStatus.textContent = 'Your account does not have an email address for password recovery.';
    return;
  }
  requestPasswordReset(email, profilePasswordResetButton);
});

document.getElementById('closeProfileButton').addEventListener('click', () => {
  profileDialog.close();
});

async function saveOwnPlayerProfile(fields) {
  if (!authSession?.user) throw new Error('Sign in to update your player profile.');
  return dataRequest('player_profiles', 'on_conflict=user_id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=minimal',
    body: {
      user_id: authSession.user.id,
      display_name: getDisplayName(),
      last_seen_at: new Date().toISOString(),
      ...fields
    }
  });
}

profileNameForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const username = profileNameInput.value.trim();
  if (!username) {
    profileStatus.textContent = 'Username cannot be empty.';
    profileNameInput.focus();
    return;
  }
  if (!authSession?.user) {
    clearAuthSession('Your session has expired. Please sign in again.');
    return;
  }

  profileNameSubmitButton.disabled = true;
  profileStatus.textContent = 'Updating your username…';
  try {
    const user = await authRequest('/user', {
      method: 'PUT',
      accessToken: authSession.access_token,
      body: {
        data: {
          ...authSession.user.user_metadata,
          display_name: username
        }
      }
    });
    if (!user?.id) throw new Error('The server did not return the updated profile.');

    saveAuthSession({ ...authSession, user });
    try {
      await Promise.all([
        saveOwnPlayerProfile({ display_name: username }),
        dataRequest('player_scores', `user_id=eq.${encodeURIComponent(user.id)}`, {
          method: 'PATCH',
          prefer: 'return=minimal',
          body: { display_name: username }
        })
      ]);
      if (communityDialog.open && !chatPanel.hidden) await loadChatMessages();
      profileStatus.textContent = 'Username updated.';
    } catch (error) {
      profileStatus.textContent = `Username updated, but the community profile could not be updated: ${communityErrorMessage(error)}`;
    }
  } catch (error) {
    profileStatus.textContent = error.message || 'Unable to update your username.';
  } finally {
    profileNameSubmitButton.disabled = false;
  }
});

profilePictureForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const file = profilePictureInput.files?.[0];
  if (!file) {
    profileStatus.textContent = 'Choose a profile picture to upload.';
    profilePictureInput.focus();
    return;
  }
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    profileStatus.textContent = 'Choose a PNG, JPEG, or WebP image.';
    profilePictureInput.focus();
    return;
  }
  if (file.size > MAX_PROFILE_PHOTO_SIZE) {
    profileStatus.textContent = 'Profile pictures must be 2 MB or smaller.';
    profilePictureInput.focus();
    return;
  }
  if (!authSession?.user) {
    clearAuthSession('Your session has expired. Please sign in again.');
    return;
  }

  profilePictureSubmitButton.disabled = true;
  profileStatus.textContent = 'Uploading profile picture…';
  try {
    const path = `${authSession.user.id}/avatar`;
    await storageRequest(`object/${PROFILE_PHOTOS_BUCKET}/${encodeStoragePath(path)}`, {
      method: 'POST',
      body: file,
      contentType: file.type,
      upsert: true
    });
    await saveOwnPlayerProfile({ avatar_path: path });
    await loadOwnPlayerProfile();
    profileStatus.textContent = 'Profile picture updated.';
    profilePictureForm.reset();
  } catch (error) {
    profileStatus.textContent = `Unable to update profile picture: ${communityErrorMessage(error)}`;
  } finally {
    profilePictureSubmitButton.disabled = false;
  }
});

profileCountryForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const country = profileCountryInput.value.trim();
  if (country.length === 1) {
    profileStatus.textContent = 'Enter a country name or leave the field blank.';
    profileCountryInput.focus();
    return;
  }
  if (!authSession?.user) {
    clearAuthSession('Your session has expired. Please sign in again.');
    return;
  }

  profileCountrySubmitButton.disabled = true;
  profileStatus.textContent = 'Saving country…';
  try {
    await saveOwnPlayerProfile({ country: country || null });
    profileCountryDisplay.textContent = country || 'Not set';
    profileStatus.textContent = 'Country updated.';
  } catch (error) {
    profileStatus.textContent = `Unable to update country: ${communityErrorMessage(error)}`;
  } finally {
    profileCountrySubmitButton.disabled = false;
  }
});

footerToggleButton.addEventListener('click', () => {
  const isCollapsed = document.querySelector('.footer').classList.toggle('footer-collapsed');
  footerToggleButton.textContent = isCollapsed ? '⛶' : '−';
  const action = isCollapsed ? 'Restore footer' : 'Minimize footer';
  footerToggleButton.setAttribute('aria-label', action);
  footerToggleButton.title = action;
  footerToggleButton.setAttribute('aria-expanded', String(!isCollapsed));
});

signInModeButton.addEventListener('click', () => setAuthMode('sign-in'));
createModeButton.addEventListener('click', () => setAuthMode('sign-up'));

function startOAuthSignIn(provider) {
  const authorizeUrl = new URL(`${SUPABASE_URL}/auth/v1/authorize`);
  authorizeUrl.searchParams.set('provider', provider);
  authorizeUrl.searchParams.set('redirect_to', AUTH_REDIRECT_URL);
  window.location.assign(authorizeUrl);
}

async function startOAuthIdentityLink(provider, button) {
  if (!authSession?.user?.id || !authSession.access_token) {
    profileStatus.textContent = 'Your session has expired. Please sign in again before linking a provider.';
    return;
  }

  button.disabled = true;
  profileStatus.textContent = `Connecting ${provider === 'github' ? 'GitHub' : 'Google'}…`;
  try {
    const query = new URLSearchParams({
      provider,
      redirect_to: AUTH_REDIRECT_URL,
      skip_http_redirect: 'true'
    });
    const response = await authRequest(`/user/identities/authorize?${query}`, {
      method: 'GET',
      accessToken: authSession.access_token
    });
    if (typeof response?.url !== 'string' || !response.url) {
      throw new Error('Supabase did not return an authorization URL.');
    }

    sessionStorage.setItem(PENDING_OAUTH_LINK_KEY, JSON.stringify({
      userId: authSession.user.id,
      provider,
      startedAt: Date.now()
    }));
    window.location.assign(response.url);
  } catch (error) {
    const providerName = provider === 'github' ? 'GitHub' : 'Google';
    profileStatus.textContent = /linking.*disabled|disabled.*linking/i.test(error.message)
      ? 'Enable manual identity linking in Supabase Auth settings, then try again.'
      : `Unable to link ${providerName}: ${error.message}`;
    button.disabled = false;
  }
}

githubSignInButton.addEventListener('click', () => startOAuthSignIn('github'));
linkGithubButton.addEventListener('click', () => startOAuthIdentityLink('github', linkGithubButton));
forgotPasswordButton.addEventListener('click', async () => {
  if (!emailInput.reportValidity()) return;
  requestPasswordReset(emailInput.value.trim(), forgotPasswordButton);
});

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  authSubmitButton.disabled = true;
  profileStatus.textContent = authMode === 'sign-up' ? 'Creating your account…' : 'Signing in…';

  try {
    if (authMode === 'sign-up') {
      const signup = await authRequest(`/signup?redirect_to=${encodeURIComponent(AUTH_REDIRECT_URL)}`, {
        body: {
          email: emailInput.value.trim(),
          password: passwordInput.value,
          data: { display_name: displayNameInput.value.trim() }
        }
      });

      if (signup.access_token) {
        saveAuthSession({
          ...signup,
          expires_at: Math.floor(Date.now() / 1000) + signup.expires_in
        });
        publishBestScore(game.best);
        profileStatus.textContent = 'Your account is ready.';
      } else {
        setAuthMode('sign-in');
        resendConfirmationButton.hidden = false;
        profileStatus.textContent = 'If this email is already registered, sign in instead. If this is a new account, check your email to confirm it.';
      }
    } else {
      const session = await authRequest('/token?grant_type=password', {
        body: {
          email: emailInput.value.trim(),
          password: passwordInput.value
        }
      });
      saveAuthSession({
        ...session,
        expires_at: Math.floor(Date.now() / 1000) + session.expires_in
      });
      publishBestScore(game.best);
      profileStatus.textContent = 'Welcome back, star sailor! Your account has successfully been signed in.';
    }
    passwordInput.value = '';
  } catch (error) {
    profileStatus.textContent = error.message || 'Unable to complete the authentication request.';
  } finally {
    authSubmitButton.disabled = false;
  }
});

document.getElementById('cancelPasswordResetButton').addEventListener('click', () => {
  showSignInForm();
});

passwordResetForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!passwordRecoverySession) {
    profileStatus.textContent = 'This password reset link is invalid or has expired. Request a new one to continue.';
    showSignInForm(profileStatus.textContent);
    return;
  }
  if (newPasswordInput.value !== confirmPasswordInput.value) {
    profileStatus.textContent = 'The passwords do not match.';
    confirmPasswordInput.focus();
    return;
  }

  passwordResetSubmitButton.disabled = true;
  profileStatus.textContent = 'Updating your password…';
  try {
    await authRequest('/user', {
      method: 'PUT',
      accessToken: passwordRecoverySession.accessToken,
      body: { password: newPasswordInput.value }
    });
    showSignInForm('Password updated. Sign in with your new password.');
  } catch (error) {
    profileStatus.textContent = error.message || 'Unable to update your password.';
  } finally {
    passwordResetSubmitButton.disabled = false;
  }
});

resendConfirmationButton.addEventListener('click', async () => {
  resendConfirmationButton.disabled = true;
  profileStatus.textContent = 'Requesting a new confirmation email…';
  try {
    await authRequest('/resend', {
      body: {
        type: 'signup',
        email: emailInput.value.trim(),
        options: { emailRedirectTo: AUTH_REDIRECT_URL }
      }
    });
    profileStatus.textContent = 'If that account needs confirmation, a new link has been sent. Check your inbox and spam folder.';
  } catch (error) {
    profileStatus.textContent = error.message || 'Unable to resend the confirmation email.';
  } finally {
    resendConfirmationButton.disabled = false;
  }
});

communityButton.addEventListener('click', () => {
  communityDialog.showModal();
  selectCommunityTab('leaderboard');
  if (chatRefreshTimer) clearInterval(chatRefreshTimer);
  chatRefreshTimer = setInterval(() => {
    if (!communityDialog.open) return;
    if (!chatPanel.hidden) loadChatMessages();
    else if (!directMessagesPanel.hidden && authSession?.user) loadDirectMessages();
  }, 5000);
});

document.getElementById('closeCommunityButton').addEventListener('click', () => {
  communityDialog.close();
});

communityDialog.addEventListener('close', () => {
  if (chatRefreshTimer) clearInterval(chatRefreshTimer);
  chatRefreshTimer = null;
  pendingChatDeleteButton = null;
  chatDeleteConfirm.hidden = true;
});

closeCommunityImageViewer.addEventListener('click', () => {
  communityImageViewer.close();
});

communityImageViewer.addEventListener('click', (event) => {
  if (event.target === communityImageViewer) communityImageViewer.close();
});

communityImageViewer.addEventListener('close', () => {
  communityImageViewerImage.removeAttribute('src');
  communityImageViewerImage.alt = '';
});

leaderboardTab.addEventListener('click', () => selectCommunityTab('leaderboard'));
chatTab.addEventListener('click', () => selectCommunityTab('chat'));
directMessagesTab.addEventListener('click', () => selectCommunityTab('messages'));

playerProfileMessageButton.addEventListener('click', () => {
  openDirectMessage(playerProfileMessageButton.dataset.playerId, playerProfileName.textContent);
});

directMessageLoginButton.addEventListener('click', () => {
  communityDialog.close();
  profileDialog.showModal();
});

directMessageConversations.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-player-id]');
  if (!button) return;
  selectedDirectMessageUserId = button.dataset.playerId;
  selectedDirectMessageName = button.querySelector('strong')?.textContent || 'Player';
  loadDirectMessages();
});

directMessageList.addEventListener('click', (event) => {
  const image = event.target.closest('img.direct-message-image');
  if (image) {
    openCommunityImage(image);
    return;
  }
  const deleteButton = event.target.closest('button[data-delete-id]');
  if (!deleteButton || !authSession?.user) return;
  pendingChatDeleteButton = deleteButton;
  chatDeleteConfirm.hidden = false;
  chatDeleteConfirmButton.disabled = false;
  chatDeleteConfirmButton.focus();
});

directMessageForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!authSession?.user || !selectedDirectMessageUserId) {
    communityStatus.textContent = 'Choose a player to message.';
    return;
  }
  const message = directMessageInput.value.trim();
  const imageFile = directMessageImageInput.files?.[0] || null;
  if (!message && !imageFile) {
    communityStatus.textContent = 'Write a message or attach an image.';
    return;
  }
  if (message.length > MAX_DIRECT_MESSAGE_LENGTH) {
    communityStatus.textContent = 'Messages can be up to 1000 characters.';
    return;
  }
  if (imageFile && !CHAT_IMAGE_TYPES.has(imageFile.type)) {
    communityStatus.textContent = 'Choose a PNG, JPEG, GIF,or WebP image.';
    directMessageImageInput.focus();
    return;
  }
  if (imageFile && imageFile.size > MAX_CHAT_IMAGE_SIZE) {
    communityStatus.textContent = 'Direct message images must be 2 MB or smaller.';
    directMessageImageInput.focus();
    return;
  }

  if (message && !(await isTextSafe(message))) {
    communityStatus.textContent = 'That message is not allowed. Please keep it friendly!';
    return;
  }

  directMessageSendButton.disabled = true;
  directMessageImageInput.disabled = true;
  communityStatus.textContent = imageFile ? 'Sending direct message and image…' : 'Sending direct message…';
  try {
    const imagePath = imageFile ? `${authSession.user.id}/${crypto.randomUUID()}` : null;
    await dataRequest('direct_messages', '', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        sender_id: authSession.user.id,
        recipient_id: selectedDirectMessageUserId,
        message,
        image_path: imagePath
      }
    });
    if (imageFile) {
      try {
        await storageRequest(
          `object/${DIRECT_MESSAGE_IMAGES_BUCKET}/${encodeStoragePath(imagePath)}`,
          { method: 'POST', body: imageFile, contentType: imageFile.type }
        );
      } catch (uploadError) {
        try {
          await dataRequest(
            'direct_messages',
            `image_path=eq.${encodeURIComponent(imagePath)}&sender_id=eq.${encodeURIComponent(authSession.user.id)}`,
            { method: 'DELETE', prefer: 'return=minimal' }
          );
        } catch (cleanupError) {
          console.warn('Unable to remove the direct message record after image upload failed:', cleanupError);
        }
        throw uploadError;
      }
    }
    directMessageForm.reset();
    communityStatus.textContent = imageFile ? 'Direct message and image sent.' : 'Direct message sent.';
    await loadDirectMessages();
  } catch (error) {
    communityStatus.textContent = communityErrorMessage(error);
  } finally {
    directMessageSendButton.disabled = false;
    directMessageImageInput.disabled = false;
  }
});

leaderboardList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-player-id]');
  if (button) openPlayerProfile(button.dataset.playerId);
});

communityLoginButton.addEventListener('click', () => {
  communityDialog.close();
  profileDialog.showModal();
});

document.getElementById('closePlayerProfileButton').addEventListener('click', () => {
  playerProfileDialog.close();
});

playerProfileDialog.addEventListener('close', () => {
  clearProfileAvatar(playerProfileAvatar, playerProfileAvatarFallback);
});

chatForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!authSession?.user) {
    communityStatus.textContent = 'Sign in to send a message.';
    return;
  }
  const message = chatMessageInput.value.trim();
  const imageFile = chatImageInput.files?.[0] || null;
  if (!message && !imageFile) {
    communityStatus.textContent = 'Write a message or attach an image.';
    return;
  }
  if (imageFile && !CHAT_IMAGE_TYPES.has(imageFile.type)) {
    communityStatus.textContent = 'Choose a PNG, JPEG, WebP, or GIF image.';
    chatImageInput.focus();
    return;
  }
  if (imageFile && imageFile.size > MAX_CHAT_IMAGE_SIZE) {
    communityStatus.textContent = 'Chat images must be 2 MB or smaller.';
    chatImageInput.focus();
    return;
  }

  if (message && !(await isTextSafe(message))) {
    communityStatus.textContent = 'That message is not allowed. Please keep it friendly!';
    return;
  }
  
  chatSendButton.disabled = true;
  chatImageInput.disabled = true;
  communityStatus.textContent = imageFile ? 'Sending message and image…' : 'Sending message…';
  try {
    let imagePath = null;
    if (imageFile) {
      imagePath = `${authSession.user.id}/${crypto.randomUUID()}`;
      await storageRequest(`object/${CHAT_IMAGES_BUCKET}/${encodeStoragePath(imagePath)}`, {
        method: 'POST',
        body: imageFile,
        contentType: imageFile.type
      });
    }
    await dataRequest('chat_messages', '', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        user_id: authSession.user.id,
        display_name: getDisplayName(),
        message,
        image_path: imagePath
      }
    });
    chatForm.reset();
    communityStatus.textContent = 'Message sent.';
    await loadChatMessages({ forceBottom: true });
  } catch (error) {
    communityStatus.textContent = communityErrorMessage(error);
  } finally {
    chatSendButton.disabled = false;
    chatImageInput.disabled = false;
  }
});

chatMessages.addEventListener('click', async (event) => {
    const image = event.target.closest('img.chat-image');
    if (image) {
      openCommunityImage(image);
      return;
    }
  const profileLink = event.target.closest('button[data-player-id]');
  if (profileLink) {
    openPlayerProfile(profileLink.dataset.playerId);
    return;
  }

  const deleteButton = event.target.closest('button[data-delete-id]');
  if (deleteButton) {
    if (!authSession?.user) return;
    pendingChatDeleteButton = deleteButton;
    chatDeleteConfirm.hidden = false;
    chatDeleteConfirmButton.disabled = false;
    chatDeleteConfirmButton.focus();
    return;
  }

  const button = event.target.closest('button[data-report-id]');
  if (!button || !authSession?.user) return;
  button.disabled = true;
  try {
    await dataRequest('chat_reports', '', {
      method: 'POST',
      prefer: 'return=minimal',
      body: {
        message_id: button.dataset.reportId,
        reporter_id: authSession.user.id
      }
    });
    communityStatus.textContent = 'Message reported. Thank you.';
    button.textContent = 'Reported';
    button.setAttribute('aria-label', 'Message reported');
  } catch (error) {
    const isDuplicateReport = error.code === '23505' ||
      /duplicate key value violates unique constraint ["']chat_reports_pkey["']/i.test(error.message);
    if (isDuplicateReport) {
      communityStatus.textContent = 'You already reported this message.';
      button.textContent = 'Reported';
      button.setAttribute('aria-label', 'You already reported this message');
      return;
    }
    communityStatus.textContent = `Unable to report message: ${communityErrorMessage(error)}`;
    button.disabled = false;
  }
});

directMessageList.addEventListener('keydown', handleCommunityImageKeydown);
chatMessages.addEventListener('keydown', handleCommunityImageKeydown);

chatDeleteCancelButton.addEventListener('click', () => {
  const deleteButton = pendingChatDeleteButton;
  pendingChatDeleteButton = null;
  chatDeleteConfirm.hidden = true;
  deleteButton?.focus();
});

chatDeleteConfirmButton.addEventListener('click', async () => {
  const deleteButton = pendingChatDeleteButton;
  if (!deleteButton || !authSession?.user) {
    pendingChatDeleteButton = null;
    chatDeleteConfirm.hidden = true;
    return;
  }

  chatDeleteConfirmButton.disabled = true;
  deleteButton.disabled = true;
  try {
    const isDirectMessage = deleteButton.dataset.deleteType === 'direct-message';
    const table = isDirectMessage ? 'direct_messages' : 'chat_messages';
    const ownerColumn = isDirectMessage ? 'sender_id' : 'user_id';
    await dataRequest(
      table,
      `id=eq.${encodeURIComponent(deleteButton.dataset.deleteId)}&${ownerColumn}=eq.${encodeURIComponent(authSession.user.id)}`,
      {
        method: 'DELETE',
        prefer: 'return=minimal'
      }
    );
    deleteButton.closest('.chat-entry, .direct-message-entry')?.remove();
    communityStatus.textContent = 'Message deleted.';
    pendingChatDeleteButton = null;
    chatDeleteConfirm.hidden = true;
    if (isDirectMessage) {
      const imagePath = deleteButton.dataset.imagePath;
      if (imagePath) {
        const imageUrl = directMessageImageUrls.get(imagePath);
        if (imageUrl) URL.revokeObjectURL(imageUrl);
        directMessageImageUrls.delete(imagePath);
        try {
          await storageRequest(
            `object/${DIRECT_MESSAGE_IMAGES_BUCKET}/${encodeStoragePath(imagePath)}`,
            { method: 'DELETE' }
          );
        } catch (imageError) {
          console.warn('Direct message deleted, but its image could not be removed:', imageError);
        }
      }
      directMessageLoadId += 1;
      await loadDirectMessages();
      return;
    }
    const imagePath = deleteButton.dataset.imagePath;
    if (imagePath) {
      try {
        await storageRequest(`object/${CHAT_IMAGES_BUCKET}/${encodeStoragePath(imagePath)}`, {
          method: 'DELETE'
        });
      } catch (imageError) {
        console.warn('Message deleted, but its image could not be removed:', imageError);
      }
    }
  } catch (error) {
    communityStatus.textContent = `Unable to delete message: ${communityErrorMessage(error)}`;
    deleteButton.disabled = false;
    chatDeleteConfirmButton.disabled = false;
  }
});

signOutButton.addEventListener('click', async () => {
  signOutButton.disabled = true;
  profileStatus.textContent = 'Signing out…';
  try {
    if (authSession?.access_token) {
      await authRequest('/logout', { accessToken: authSession.access_token });
    }
    clearAuthSession();
    setAuthMode('sign-in');
    profileStatus.textContent = 'You have signed out.';
  } catch (error) {
    clearAuthSession();
    setAuthMode('sign-in');
    profileStatus.textContent = 'Signed out locally. Your session has expired or is no longer valid.';
  } finally {
    signOutButton.disabled = false;
  }
});

async function restoreAuthSession() {
  const storedSession = localStorage.getItem(SESSION_STORAGE_KEY);
  if (!storedSession) return;

  let session;
  try {
    session = JSON.parse(storedSession);
  } catch {
    clearAuthSession();
    return;
  }
  if (!session.access_token || !session.refresh_token || !session.user) {
    clearAuthSession();
    return;
  }

  try {
    const jwtExpiration = getJwtExpiration(session.access_token);
    const expiresAt = Number.isInteger(session.expires_at)
      ? session.expires_at
      : jwtExpiration;
    if (!jwtExpiration || (expiresAt && expiresAt <= Math.floor(Date.now() / 1000) + 60)) {
      const refreshed = await refreshAuthSession(session.refresh_token);
      refreshed.user = session.user;
      saveAuthSession(refreshed);
    } else {
      const user = await authRequest('/user', {
        method: 'GET',
        accessToken: session.access_token
      });
      saveAuthSession({ ...session, user });
    }
  } catch (error) {
    if (error instanceof AuthRequestError && error.status === 401) {
      try {
        const refreshed = await refreshAuthSession(session.refresh_token);
        refreshed.user = session.user;
        saveAuthSession(refreshed);
      } catch (refreshError) {
        if (refreshError instanceof AuthRequestError && [400, 401, 403].includes(refreshError.status)) {
          clearAuthSession('Your session expired. Please sign in again.');
        } else {
          profileStatus.textContent = `Unable to verify your session: ${refreshError.message}`;
        }
      }
    } else {
      clearAuthSession('Unable to verify your session. Please sign in again.');
    }
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') clearMovementInput();
  if (document.visibilityState === 'visible') syncPlayerPresence();
});

function handlePasswordRecoveryRedirect() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  if (params.get('type') !== 'recovery') return false;

  const accessToken = params.get('access_token');
  const recoveryError = params.get('error_description') || params.get('error');
  history.replaceState(null, document.title, `${location.pathname}${location.search}`);
  if (recoveryError || !accessToken) {
    profileDialog.showModal();
    profileStatus.textContent = recoveryError || 'This password reset link is invalid or has expired. Request a new one to continue.';
    return true;
  }

  showPasswordResetForm({ accessToken });
  return true;
}

function getPendingOAuthLink() {
  const storedLink = sessionStorage.getItem(PENDING_OAUTH_LINK_KEY);
  if (!storedLink) return { pendingLink: null, invalid: false };

  try {
    const pendingLink = JSON.parse(storedLink);
    const age = pendingLink && Number.isFinite(pendingLink.startedAt)
      ? Date.now() - pendingLink.startedAt
      : Number.NaN;
    const isValid = pendingLink && typeof pendingLink === 'object' &&
      ['github', 'google'].includes(pendingLink.provider) &&
      typeof pendingLink.userId === 'string' &&
      Number.isFinite(pendingLink.startedAt) &&
      age >= 0 &&
      age < 30 * 60 * 1000;
    if (isValid) return { pendingLink, invalid: false };
  } catch {
    // Discard malformed state created before the OAuth redirect.
  }

  sessionStorage.removeItem(PENDING_OAUTH_LINK_KEY);
  return { pendingLink: null, invalid: true };
}

async function handleOAuthRedirect() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const accessToken = params.get('access_token');
  const oauthError = params.get('error_description') || params.get('error');
  if (!accessToken && !oauthError) return false;

  const { pendingLink, invalid: invalidPendingLink } = getPendingOAuthLink();
  history.replaceState(null, document.title, `${location.pathname}${location.search}`);
  profileDialog.showModal();
  if (invalidPendingLink) {
    await restoreAuthSession();
    profileStatus.textContent = 'This account-link request expired or was invalid. Please try linking the provider again.';
    return true;
  }
  if (oauthError || !accessToken) {
    if (pendingLink) {
      sessionStorage.removeItem(PENDING_OAUTH_LINK_KEY);
      await restoreAuthSession();
    }
    profileStatus.textContent = oauthError || 'Unable to complete sign in.';
    return true;
  }

  const refreshToken = params.get('refresh_token');
  if (!refreshToken) {
    if (pendingLink) {
      sessionStorage.removeItem(PENDING_OAUTH_LINK_KEY);
      await restoreAuthSession();
    }
    profileStatus.textContent = 'Sign in did not return a valid session. Please try again.';
    return true;
  }

  profileStatus.textContent = pendingLink ? 'Completing account link…' : 'Completing sign in…';
  try {
    const user = await authRequest('/user', {
      method: 'GET',
      accessToken
    });
    if (pendingLink && user.id !== pendingLink.userId) {
      sessionStorage.removeItem(PENDING_OAUTH_LINK_KEY);
      await restoreAuthSession();
      profileStatus.textContent = 'The provider sign-in did not match the account you were linking. Your existing session was kept.';
      return true;
    }
    const identityWasLinked = pendingLink &&
      (user.identities || []).some((identity) => identity.provider === pendingLink.provider);
    if (pendingLink && !identityWasLinked) {
      sessionStorage.removeItem(PENDING_OAUTH_LINK_KEY);
      await restoreAuthSession();
      profileStatus.textContent = 'The provider was not linked to your account. Please try again.';
      return true;
    }

    const expiresIn = Number(params.get('expires_in'));
    const validExpiresIn = Number.isFinite(expiresIn) && expiresIn > 0 ? expiresIn : null;
    saveAuthSession({
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: params.get('token_type') || 'bearer',
      expires_in: validExpiresIn || undefined,
      expires_at: validExpiresIn
        ? Math.floor(Date.now() / 1000) + validExpiresIn
        : getJwtExpiration(accessToken),
      user
    });
    if (pendingLink) sessionStorage.removeItem(PENDING_OAUTH_LINK_KEY);
    publishBestScore(game.best);
    profileStatus.textContent = pendingLink
      ? `${pendingLink.provider === 'github' ? 'GitHub' : 'Google'} linked to your account.`
      : 'Signed in successfully.';
  } catch (error) {
    if (pendingLink) {
      sessionStorage.removeItem(PENDING_OAUTH_LINK_KEY);
      await restoreAuthSession();
    }
    profileStatus.textContent = error.message || (pendingLink
      ? 'Unable to link this provider to your account.'
      : 'Unable to complete sign in.');
  }
  return true;
}

setAuthMode('sign-in');
updateChatAccess();
if (!handlePasswordRecoveryRedirect()) {
  handleOAuthRedirect().then((handled) => {
    if (!handled) {
      restoreAuthSession().catch((error) => {
        profileStatus.textContent = `Unable to restore your profile: ${error.message}`;
      });
    }
  }).catch((error) => {
    profileStatus.textContent = `Unable to complete sign in: ${error.message}`;
  });
}
// Close menu when clicking outside
document.addEventListener('click', (event) => {
  const menu = document.getElementById('menu');
  const toggle = document.getElementById('menuToggleButton');
  if (!menu.hidden && !menu.contains(event.target) && !toggle.contains(event.target)) {
    setMenuOpen(false);
  }
});

  const deleteBtn = document.createElement('button');
  deleteBtn.textContent = '❌ delete message';
  deleteBtn.className = 'chat-report-button'; // or use your delete-btn class
  deleteBtn.addEventListener('click', () => {
    li.remove();
  });

 async function isTextSafe(text) {
  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    'Content-Type': 'application/json'
  };

  if (authSession?.access_token) {
    headers.Authorization = `Bearer ${authSession.access_token}`;
  }

  const response = await fetch(`${SUPABASE_URL}/functions/v1/moderate`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      text: text,
      userId: authSession?.user?.id || null
    })
  });

  if (!response.ok) {
    console.error('Moderation check failed');
    return false;
  }

  const data = await response.json();
  const isBlocked =
    data?.decision === 'reject' ||
    data?.results?.some((item) => item.flagged || item.score > 0.8);

  return !isBlocked;
}

window.onload = function() {
  document.getElementById("contactForm").reset();
};

const formlyContactForm = document.getElementById("contactForm");
const formlyContactStatus = document.getElementById("contactStatus");

if (formlyContactForm) {
  formlyContactForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const submitBtn = formlyContactForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    if (formlyContactStatus) {
      formlyContactStatus.hidden = false;
      formlyContactStatus.textContent = "Sending...";
    }

    try {
      const res = await fetch(formlyContactForm.action, {
        method: formlyContactForm.method || "POST",
        body: new FormData(formlyContactForm),
        headers: {
          Accept: "application/json",
        },
      });

      if (res.ok) {
        window.location.href = "thank-you.html";
      } else {
        if (submitBtn) submitBtn.disabled = false;
        if (formlyContactStatus) {
          formlyContactStatus.textContent = "Couldn't send message. Please try again.";
        }
      }
    } catch (err) {
      if (submitBtn) submitBtn.disabled = false;
      if (formlyContactStatus) {
        formlyContactStatus.textContent = "Network error. Please try again.";
      }
    }
  });
}


const themeToggle = document.getElementById("theme-toggle");
const root = document.documentElement;

const themes = ["dark", "nebula", "light"];
const labels = {
  dark: "✨",
  nebula: "🔆",
  light: "☾"
};

function applyTheme(themeName) {
  const validTheme = themes.includes(themeName) ? themeName : "dark";

  if (validTheme === "dark") {
    root.removeAttribute("data-theme");
  } else {
    root.setAttribute("data-theme", validTheme);
  }

  localStorage.setItem("theme", validTheme);
  if (themeToggle) {
    themeToggle.textContent = labels[validTheme];
  }
}

// Load saved theme on page load
applyTheme(localStorage.getItem("theme"));

// Cycle to the next mode on click
if (themeToggle) {
  themeToggle.addEventListener("click", () => {
    const currentTheme = root.getAttribute("data-theme") || "dark";
    const currentIndex = themes.indexOf(currentTheme);
    const nextTheme = themes[(currentIndex + 1) % themes.length];
    applyTheme(nextTheme);
  });
}

