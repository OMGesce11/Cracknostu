/* Interactive showcase only: no files are read and no browser settings change. */
(() => {
  "use strict";
  const t = (key) => window.CracknostuI18n ? window.CracknostuI18n.t(`show.${key}`) : key;
  const frames = [...document.querySelectorAll('.showcase')];
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => entry.target.classList.toggle('is-visible', entry.isIntersecting)), { threshold: 0.05 });
    frames.forEach((frame) => observer.observe(frame));
  } else frames.forEach((frame) => frame.classList.add('is-visible'));

  const browserFrames = [...document.querySelectorAll('[data-demo]')];
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => entries.forEach((entry) => entry.target.classList.toggle('demo-outside', !entry.isIntersecting)));
    browserFrames.forEach((frame) => observer.observe(frame));
  }
  const visibility = () => document.documentElement.classList.toggle('demo-document-hidden', document.hidden);
  document.addEventListener('visibilitychange', visibility); visibility();

  const ram = document.querySelector('[data-demo="ramtabs"]');
  const toggle = ram.querySelector('[data-ram-toggle]');
  const panel = ram.querySelector('[data-ram-panel]');
  const limit = ram.querySelector('[data-ram-limit]');
  const ramState = ram.querySelector('[data-ram-state]');
  toggle.addEventListener('click', () => { panel.hidden = !panel.hidden; toggle.setAttribute('aria-expanded', String(!panel.hidden)); });
  const updateRam = () => { const exceeded = Number(limit.value) > 0 && Number(limit.value) < 412; ramState.classList.toggle('is-warning', exceeded); ramState.textContent = exceeded ? `${t('ramtabs.one')} · 412 MB > ${limit.value} MB` : t('ramtabs.one'); ram.querySelector('[data-ram-target-status]').textContent = t(exceeded ? 'sleep' : 'silent'); };
  limit.addEventListener('change', updateRam);

  const player = document.querySelector('[data-demo="media"] .showcase');
  const play = player.querySelector('[data-media-play]');
  const loop = player.querySelector('[data-media-loop]');
  const convert = player.querySelector('[data-media-convert]');
  const detail = player.querySelector('[data-media-detail]');
  let playing = true, loopMode = 0, showingConversion = false;
  const updatePlayer = () => {
    player.classList.toggle('is-paused', !playing);
    play.textContent = playing ? 'Ⅱ' : '▶';
    play.setAttribute('aria-pressed', String(playing));
    play.setAttribute('aria-label', playing ? t('pause') : t('play'));
    loop.textContent = `${t('loop')} ${['—', '∞', '1'][loopMode]}`;
    convert.setAttribute('aria-pressed', String(showingConversion));
    detail.textContent = showingConversion ? t('media.two') : 'MP4 → MP3 / WAV · PNG / WEBP / ICO · JSON ↔ CSV · PDF';
  };
  play.addEventListener('click', () => { playing = !playing; updatePlayer(); });
  loop.addEventListener('click', () => { loopMode = (loopMode + 1) % 3; updatePlayer(); });
  convert.addEventListener('click', () => { showingConversion = !showingConversion; updatePlayer(); });
  updatePlayer();

  const cursor = document.querySelector('[data-demo="cursors"]');
  const label = cursor.querySelector('[data-cursor-label]');
  const cursorPreview = cursor.querySelector('.cursor-preview');
  let role = 'arrow';
  cursor.querySelectorAll('button[data-role]').forEach((button) => button.addEventListener('click', () => {
    role = button.dataset.role;
    cursor.querySelectorAll('button[data-role]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    label.textContent = t(role);
    cursorPreview.dataset.role = role;
  }));

  const shield = document.querySelector('[data-demo="shield"]');
  const shieldButton = shield.querySelector('[data-shield]');
  shieldButton.addEventListener('click', () => { const enabled = shieldButton.getAttribute('aria-pressed') !== 'true'; shieldButton.setAttribute('aria-pressed', String(enabled)); shield.classList.toggle('is-disabled', !enabled); });
  const downloadsToggle = shield.querySelector('[data-downloads-toggle]');
  const downloadsList = shield.querySelector('[data-downloads-list]');
  downloadsToggle.addEventListener('click', () => { downloadsList.hidden = !downloadsList.hidden; downloadsToggle.setAttribute('aria-expanded', String(!downloadsList.hidden)); });
  const pip = shield.querySelector('[data-pip]');
  pip.addEventListener('click', () => { const enabled = pip.getAttribute('aria-pressed') !== 'true'; pip.setAttribute('aria-pressed', String(enabled)); shield.classList.toggle('is-pip', enabled); });
  let seconds = 84;
  shield.querySelectorAll('[data-seek]').forEach((button) => button.addEventListener('click', () => {
    seconds = Math.max(0, Math.min(220, seconds + Number(button.dataset.seek)));
    shield.querySelector('[data-shield-time]').textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  }));
  // Earlier miniature panels also have working demo-only controls.
  document.querySelectorAll('.extension-toggle').forEach((button) => button.addEventListener('click', () => {
    const enabled = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(enabled)); button.classList.toggle('is-on', enabled);
  }));
  const downloadToggle = document.querySelector('.ytdl-download');
  const picks = document.querySelector('.ytdl-picks');
  downloadToggle.addEventListener('click', () => { picks.hidden = !picks.hidden; downloadToggle.setAttribute('aria-expanded', String(!picks.hidden)); });
  picks.querySelectorAll('button').forEach((button) => button.addEventListener('click', () => {
    picks.querySelectorAll('button').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
  }));
  const torToggle = document.querySelector('.torx-switch');
  torToggle.addEventListener('click', () => {
    const enabled = torToggle.getAttribute('aria-pressed') !== 'true'; torToggle.setAttribute('aria-pressed', String(enabled));
    torToggle.closest('.torx-card').classList.toggle('is-demo-off', !enabled);
  });
  document.addEventListener('cracknostu:language', () => { updateRam(); updatePlayer(); label.textContent = t(role); });
  // Static state remains fully interactive when reduced motion is requested.
  if (motion.matches) frames.forEach((frame) => frame.classList.add('reduce-motion'));
})();
