const disc = document.querySelector('#disc');
const rimLights = document.querySelector('.rim-lights');
const spin = document.querySelector('#spin');
const action = document.querySelector('#action');
const config = document.querySelector('#config');
const settingsButton = document.querySelector('#settings');
const from = document.querySelector('#from');
const to = document.querySelector('#to');
const sound = document.querySelector('#sound');
const caption = document.querySelector('#caption');
const result = document.querySelector('#result');
const effects = document.querySelector('#fx');
const show = document.querySelector('.show');
const lever = document.querySelector('#lever');
const finalEffects = document.querySelector('#finale-fx');
const announcement = document.querySelector('#announcement');
const drawing = SVG(disc);
const sectorsGroup = SVG('#sectors');
const colors = ['#73efff', '#e39aff', '#ff748c', '#62ddff', '#ac9aff', '#89efb4'];
const glass = colors.map(color => drawing.gradient('radial', stops => {
  stops.stop(0, '#101427');
  stops.stop(0.65, '#20283c');
  stops.stop(1, color, 0.52);
}).attr({ gradientUnits: 'userSpaceOnUse', cx: 0, cy: 0, r: 100 }));

function point(radius, degrees) {
  const radians = degrees * Math.PI / 180;
  return [radius * Math.sin(radians), -radius * Math.cos(radians)].join(' ');
}

function drawSector(index, start, end, caption) {
  const color = index % colors.length;
  const group = sectorsGroup.group().css('--tube', colors[color]);
  const a = start + 0.9;
  const b = end - 0.9;
  const large = b - a > 180 ? 1 : 0;
  const outline = `M ${point(97, a)} A 97 97 0 ${large} 1 ${point(97, b)}
    L ${point(29, b)} A 29 29 0 ${large} 0 ${point(29, a)} Z`;
  group.path(outline).addClass('sector-face').fill(glass[color]);
  group.path(outline).addClass('sector-edge').attr('filter', 'url(#tube-glow)');
  const angle = (start + end) / 2;
  const interior = group.group().attr('transform', `rotate(${angle})`);
  interior.path('M -2.7 -89 L -1.7 -91 H 1.7 L 2.7 -89 L 0 -86 Z M -2.7 -89 H 2.7')
    .addClass('sector-gem');
  interior.plain(caption).addClass('sector-number').attr({ x: 0, y: -65 });
}
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
let first = from.valueAsNumber;
let last = to.valueAsNumber;
let soundEnabled = true;
let rotation = 0;
let audio;
let lastWinner = null;

// La ilustración tiene un piloto cada 15 grados, salvo en la posición de la pinza.
for (let degrees = 15; degrees < 360; degrees += 15) {
  const angle = degrees * Math.PI / 180;
  const lamp = document.createElement('i');
  lamp.style.left = (50 + 34.5 * Math.sin(angle)) + '%';
  const radiusY = Math.cos(angle) > 0 ? 36 : 34.5;
  lamp.style.top = (50 - radiusY * Math.cos(angle)) + '%';
  lamp.style.transform = `translate(-50%, -50%) rotate(${degrees}deg)`;
  rimLights.append(lamp);
}

try {
  const saved = sessionStorage.getItem('after-poli:last-winner');
  if (saved !== null && Number.isSafeInteger(Number(saved))) lastWinner = Number(saved);
  const savedConfig = JSON.parse(sessionStorage.getItem('after-poli:config'));
  if (savedConfig && validRange(savedConfig.first, savedConfig.last)) {
    first = savedConfig.first;
    last = savedConfig.last;
    soundEnabled = savedConfig.soundEnabled !== false;
  }
} catch { /* Si el navegador bloquea el almacenamiento local, se conserva en memoria. */ }

function validRange(low, high) {
  return Number.isSafeInteger(low) && Number.isSafeInteger(high) &&
    low <= high && Number.isSafeInteger(high - low + 1);
}

function onlyPreviousWinner() {
  return first === last && first === lastWinner;
}

function drawTicket() {
  const skipPrevious = lastWinner !== null && lastWinner >= first && lastWinner <= last;
  const eligible = last - first + 1 - Number(skipPrevious);
  // El rechazo del tramo sobrante evita favorecer a algunos boletos al usar el módulo.
  const space = 2 ** 53;
  const limit = space - (space % eligible);
  const words = new Uint32Array(2);
  let sample;
  do {
    crypto.getRandomValues(words);
    sample = (words[0] & 0x1fffff) * 2 ** 32 + words[1];
  } while (sample >= limit);
  const candidate = first + (sample % eligible);
  return skipPrevious && candidate >= lastWinner ? candidate + 1 : candidate;
}

function rangeLabel(low, high) {
  return low === high ? String(low) : `${low} – ${high}`;
}

function digitCount() {
  return String(Math.max(Math.abs(first), Math.abs(last))).length;
}

function availableDigits(prefix, low, high) {
  // Las cadenas tienen el mismo ancho, así que su orden coincide con el numérico.
  const remaining = low.length - prefix.length - 1;
  return [...'0123456789'].filter(digit => {
    const next = prefix + digit;
    return next + '9'.repeat(remaining) >= low && next + '0'.repeat(remaining) <= high;
  });
}

function renderRound(digits) {
  rimLights.classList.remove('settled');
  sectorsGroup.clear();
  const sectors = digits.length < 9 ? [...digits, ...digits] : digits;
  const angle = 360 / sectors.length;
  sectors.forEach((digit, i) => drawSector(i, i * angle, (i + 1) * angle, digit));
  rotation = -angle / 2;
  disc.style.transform = `rotate(${rotation}deg)`;
  return sectors;
}

function ready() {
  stopWinnerMusic();
  effects.replaceChildren();
  finalEffects.replaceChildren();
  announcement.textContent = '';
  show.classList.remove('winner');
  caption.textContent = 'Números en juego';
  result.textContent = rangeLabel(first, last);
  action.textContent = onlyPreviousWinner() ? 'Cambiar rango' : 'Girar la ruleta';
  lever.disabled = onlyPreviousWinner();
  const positive = last >= 0 && first >= 0;
  const negative = last < 0;
  const min = positive ? first : negative ? Math.abs(last) : 0;
  const max = Math.max(Math.abs(first), Math.abs(last));
  renderRound(availableDigits('', String(min).padStart(digitCount(), '0'), String(max)));
}

function tone(frequency, seconds, volume, type = 'sine', delay = 0, endFrequency = frequency) {
  if (!soundEnabled || !audio || audio.state !== 'running') return;
  const start = audio.currentTime + delay;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  if (endFrequency !== frequency) {
    osc.frequency.exponentialRampToValueAtTime(endFrequency, start + seconds);
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start(start);
  osc.stop(start + seconds);
  osc.onended = () => { osc.disconnect(); gain.disconnect(); };
}

function playReveal(round, final) {
  if (final) {
    // Golpe de entrada y fundamental una octava más alta para altavoces pequeños.
    tone(147, 0.30, 0.19, 'sine', 0, 52);
    tone(130.81, 0.78, 0.09, 'triangle', 0.025);
    // Arpegio de do mayor con novena y una cola de campana en el último do.
    [392, 523.25, 659.25, 783.99, 1046.50].forEach((note, i) => {
      tone(note, 0.65, 0.085, 'triangle', i * 0.105);
      tone(note * 2, 0.28, 0.025, 'sine', i * 0.105);
    });
    tone(587.33, 0.94, 0.055, 'sine', 0.42);
    tone(1046.50, 0.80, 0.038, 'sine', 0.66);
    tone(1046.50, 0.68, 0.017, 'sine', 0.91);
    return;
  }
  [392, 493.88, 587.33].forEach((note, i) => {
    tone(note * (1 + (round % 3) / 8), 0.25, 0.09, 'triangle', i * 0.09);
  });
}

// Música del ganador: si existe musica/ganador.mp3 se usa ese archivo;
// si no, suena una versión sintetizada del estribillo de Jingle Bells.
const winnerTrack = new Audio('musica/ganador.mp3');
winnerTrack.preload = 'auto';
let winnerTrackReady = false;
winnerTrack.addEventListener('canplaythrough', () => { winnerTrackReady = true; });
winnerTrack.addEventListener('error', () => { winnerTrackReady = false; });
let musicBus = null;
let musicTimer = null;
let trackFade = null;

function note(bus, frequency, start, seconds, volume, type) {
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  osc.connect(gain);
  gain.connect(bus);
  osc.start(start);
  osc.stop(start + seconds + 0.02);
  osc.onended = () => { osc.disconnect(); gain.disconnect(); };
}

function playJingle(delay) {
  if (!audio || audio.state !== 'running') return;
  const hz = { C3: 130.81, F3: 174.61, G3: 196.00, C4: 261.63, D4: 293.66,
    E4: 329.63, F4: 349.23, G4: 392.00 };
  // Estribillo de Jingle Bells (dominio público), pulsos de negra.
  const melody = [
    ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2],
    ['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5], ['E4', 4],
    ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5], ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5],
    ['E4', 1], ['D4', 1], ['D4', 1], ['E4', 1], ['D4', 2], ['G4', 2],
    ['E4', 1], ['E4', 1], ['E4', 2], ['E4', 1], ['E4', 1], ['E4', 2],
    ['E4', 1], ['G4', 1], ['C4', 1.5], ['D4', 0.5], ['E4', 4],
    ['F4', 1], ['F4', 1], ['F4', 1.5], ['F4', 0.5], ['F4', 1], ['E4', 1], ['E4', 1], ['E4', 0.5], ['E4', 0.5],
    ['G4', 1], ['G4', 1], ['F4', 1], ['D4', 1], ['C4', 4]
  ];
  const bass = ['C3', 'C3', 'C3', 'C3', 'F3', 'C3', 'G3', 'G3',
    'C3', 'C3', 'C3', 'C3', 'F3', 'C3', 'G3', 'C3'];
  const beat = 0.27;
  musicBus = audio.createGain();
  musicBus.gain.value = 1;
  musicBus.connect(audio.destination);
  const start = audio.currentTime + delay;
  let t = 0;
  for (const [name, beats] of melody) {
    const f = hz[name];
    const at = start + t * beat;
    const length = Math.max(0.22, beats * beat * 0.95);
    note(musicBus, f, at, length, 0.075, 'triangle');
    note(musicBus, f * 2, at, Math.min(length, 0.35), 0.022, 'sine');
    t += beats;
  }
  bass.forEach((name, bar) => {
    note(musicBus, hz[name], start + bar * 4 * beat, beat * 1.8, 0.06, 'sine');
    note(musicBus, hz[name] * 1.5, start + (bar * 4 + 2) * beat, beat * 1.6, 0.03, 'triangle');
    // Cascabeles en cada pulso.
    for (let b = 0; b < 4; b++) {
      note(musicBus, 5200 + (b % 2) * 700, start + (bar * 4 + b) * beat, 0.07, 0.012, 'square');
    }
  });
}

function playWinnerMusic() {
  if (!soundEnabled) return;
  stopWinnerMusic(true);
  const delay = 0.85; // Deja sonar primero la fanfarria del número.
  if (winnerTrackReady) {
    musicTimer = setTimeout(() => {
      winnerTrack.currentTime = 0;
      winnerTrack.volume = 1;
      winnerTrack.play().catch(() => playJingle(0));
    }, delay * 1000);
  } else {
    playJingle(delay);
  }
}

function stopWinnerMusic(immediate = false) {
  clearTimeout(musicTimer);
  clearInterval(trackFade);
  if (!winnerTrack.paused) {
    if (immediate) {
      winnerTrack.pause();
    } else {
      // Bajada de volumen suave antes de pausar.
      trackFade = setInterval(() => {
        winnerTrack.volume = Math.max(0, winnerTrack.volume - 0.08);
        if (winnerTrack.volume === 0) { clearInterval(trackFade); winnerTrack.pause(); }
      }, 30);
    }
  }
  if (musicBus && audio) {
    const bus = musicBus;
    musicBus = null;
    const now = audio.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(bus.gain.value, now);
    bus.gain.linearRampToValueAtTime(0, now + (immediate ? 0.03 : 0.4));
    setTimeout(() => bus.disconnect(), immediate ? 60 : 450);
  }
}

function revealEffect(round, final) {
  effects.replaceChildren();
  if (reducedMotion.matches) return;
  const layer = final ? finalEffects : effects;
  const kind = final ? 'confetti' : round % 2 ? 'ray' : 'ring';
  const total = final ? 48 : kind === 'ray' ? 14 : 1;
  for (let i = 0; i < total; i++) {
    const particle = document.createElement('i');
    particle.className = kind;
    particle.style.setProperty('--fx', colors[(i + round) % colors.length]);
    if (kind === 'ray') particle.style.setProperty('--angle', `${i * 360 / total + round * 8}deg`);
    if (final) {
      particle.style.setProperty('--x', Math.random() * 100 + '%');
      particle.style.setProperty('--drift', (Math.random() - 0.5) * 100 + 'px');
      particle.style.setProperty('--delay', Math.random() * 0.4 + 's');
    }
    layer.append(particle);
  }
}

function sectorAtPointer(degrees, count) {
  const angle = ((-degrees % 360) + 360) % 360;
  return Math.min(count - 1, Math.floor(angle / 360 * count));
}

function turnTo(index, groups, round, final, updatePointer) {
  const sector = 360 / groups.length;
  const target = 360 - (index + 0.5) * sector;
  const start = rotation;
  const revolutions = final ? 5 : 3 + round % 2;
  const travel = 360 * revolutions + (target - start + 360) % 360;
  const spinTime = final ? 6800 : 2450 + (round % 3) * 250;
  const duration = reducedMotion.matches ? 0 : spinTime;
  const began = performance.now();
  let lastTick = -Infinity;
  let previousSector = -1;
  return new Promise(resolve => {
    function frame(now) {
      const progress = duration ? Math.min(1, (now - began) / duration) : 1;
      // El giro final acelera desde reposo y dedica los últimos segundos al frenado.
      const distance = final
        ? progress ** 2 * (6 - 8 * progress + 3 * progress ** 2)
        : 1 - (1 - progress) ** 3;
      rotation = progress === 1 ? target : start + travel * distance;
      disc.style.transform = `rotate(${rotation}deg)`;
      if (!reducedMotion.matches) {
        rimLights.style.setProperty('--phase', (rotation - target) + 'deg');
      }
      const pointer = sectorAtPointer(rotation, groups.length);
      if (pointer !== previousSector || progress === 1) {
        const sectors = sectorsGroup.node.children;
        sectors[previousSector]?.classList.remove('under-pointer');
        sectors[pointer].classList.add('under-pointer');
        updatePointer(groups[pointer]);
        if (now - lastTick > 60 && progress < 1) {
          tone(760 + round % 3 * 120, 0.055, 0.055, 'triangle');
          lastTick = now;
        }
        previousSector = pointer;
      }
      if (progress < 1) requestAnimationFrame(frame);
      else resolve(groups[pointer]);
    }
    requestAnimationFrame(frame);
  });
}

function prepareDisplay(width, negative) {
  result.replaceChildren();
  if (negative) result.append('−');
  result.style.setProperty('--places', width + Number(negative));
  return Array.from({length: width}, () => {
    const slot = document.createElement('span');
    slot.className = 'digit pending';
    slot.textContent = '–';
    result.append(slot);
    return slot;
  });
}

async function flyDigitToSlot(slot, final) {
  if (reducedMotion.matches || !slot.animate) return;
  const source = disc.querySelector('.under-pointer .sector-number').getBoundingClientRect();
  const destination = slot.getBoundingClientRect();
  const startX = source.left + source.width / 2;
  const startY = source.top + source.height / 2;
  const endX = destination.left + destination.width / 2;
  const endY = destination.top + destination.height / 2;
  const lift = Math.min(120, Math.hypot(endX - startX, endY - startY) * 0.22);
  const controlY = Math.max(24, Math.min(startY, endY) - lift);

  const token = document.createElement('span');
  token.className = 'flying-digit';
  token.setAttribute('aria-hidden', 'true');
  token.textContent = slot.textContent;
  document.body.append(token);
  // Muestrear la curva mantiene el trayecto en las coordenadas reales de la pantalla.
  const frames = Array.from({length: 21}, (_, i) => {
    const t = i / 20;
    const x = startX + (endX - startX) * t;
    const y = (1 - t) ** 2 * startY + 2 * (1 - t) * t * controlY + t ** 2 * endY;
    const scale = 0.74 + 0.32 * Math.sin(Math.PI * t);
    return { transform: `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${scale})` };
  });
  try {
    await token.animate(frames, {
      duration: final ? 690 : 490, easing: 'cubic-bezier(.35,.03,.24,1)', fill: 'both'
    }).finished;
  } catch (error) {
    if (error.name !== 'AbortError') throw error;
  } finally {
    token.remove();
  }
}

async function spinWheel() {
  if (onlyPreviousWinner()) {
    settingsButton.click();
    return;
  }
  spin.disabled = lever.disabled = settingsButton.disabled = true;
  stopWinnerMusic();
  if (soundEnabled) {
    try {
      audio ??= new AudioContext();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
    } catch { /* El sorteo también funciona cuando no hay salida de audio. */ }
  }
  // Elegir el boleto completo da la misma probabilidad a todos los participantes.
  const ticket = drawTicket();
  const width = digitCount();
  const negative = ticket < 0;
  const low = String(negative ? Math.max(1, -last) : Math.max(0, first)).padStart(width, '0');
  const high = String(negative ? -first : last).padStart(width, '0');
  const target = String(Math.abs(ticket)).padStart(width, '0');
  let prefix = '';
  show.classList.remove('winner');
  finalEffects.replaceChildren();
  effects.replaceChildren();
  announcement.textContent = '';
  const slots = prepareDisplay(width, negative);
  for (let round = 0; round < width; round++) {
    const digits = availableDigits(prefix, low, high);
    const sectors = renderRound(digits);
    const final = round === width - 1;
    caption.textContent = final ? 'Última cifra' : `Cifra ${round + 1} de ${width}`;
    const slot = slots[round];
    slot.className = final ? 'digit rolling last-digit' : 'digit rolling';
    const stage = disc.parentElement;
    stage.classList.toggle('last-spin', final);
    stage.classList.add('spinning');
    const copy = Math.floor(Math.random() * (sectors.length / digits.length));
    const stopIndex = digits.indexOf(target[round]) + copy * digits.length;
    const landed = await turnTo(stopIndex, sectors, round, final, digit => {
      slot.textContent = digit;
    });
    stage.classList.remove('spinning', 'last-spin');
    rimLights.classList.add('settled');
    prefix += landed;
    slot.className = 'digit receiving';
    if (final && !reducedMotion.matches) {
      tone(261.63, 0.56, 0.048, 'triangle', 0, 523.25);
    }
    await flyDigitToSlot(slot, final);
    slot.className = 'digit locked';
    if (final) {
      if (!reducedMotion.matches) await pause(480);
      caption.textContent = '¡Número ganador!';
      show.classList.add('winner');
      announcement.textContent = `Número ganador: ${result.textContent}.`;
      lastWinner = ticket;
      try {
        sessionStorage.setItem('after-poli:last-winner', String(ticket));
      } catch { /* La exclusión sigue activa en memoria. */ }
    } else {
      announcement.textContent = `Cifra ${round + 1}: ${landed}.`;
    }
    revealEffect(round, final);
    playReveal(round, final);
    if (final) playWinnerMusic();
    if (!final) {
      await pause(reducedMotion.matches ? 240 : 550);
      effects.replaceChildren();
    }
  }
  action.textContent = onlyPreviousWinner() ? 'Cambiar rango' : 'Nuevo sorteo';
  spin.disabled = settingsButton.disabled = false;
  lever.disabled = onlyPreviousWinner();
}

settingsButton.addEventListener('click', () => {
  from.value = first;
  to.value = last;
  sound.checked = soundEnabled;
  document.querySelector('#error').textContent = '';
  config.showModal();
});
document.querySelector('#cancel').addEventListener('click', () => config.close());
document.querySelector('#config-form').addEventListener('submit', event => {
  event.preventDefault();
  const low = from.valueAsNumber;
  const high = to.valueAsNumber;
  if (!validRange(low, high)) {
    document.querySelector('#error').textContent = 'Usa enteros válidos y un valor final igual o mayor que el inicial.';
    return;
  }
  first = low;
  last = high;
  soundEnabled = sound.checked;
  try {
    sessionStorage.setItem('after-poli:config', JSON.stringify({ first, last, soundEnabled }));
  } catch { /* La configuración sigue activa en esta página. */ }
  config.close();
  ready();
});
lever.addEventListener('click', spinWheel);
spin.addEventListener('click', spinWheel);
ready();
