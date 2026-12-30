// Auto calibration when the camera opens: checks the light on you and the sound in the room,
// lets the camera correct its own exposure, white balance and focus where the phone allows it,
// and gives one plain tip when something needs you (more light, a quieter place).

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Average brightness (0–1) of the whole picture and of its centre, where your face usually is. */
export function brightness(video) {
  const c = document.createElement('canvas');
  const w = 40;
  const h = Math.max(1, Math.round((w * video.videoHeight) / video.videoWidth));
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, w, h);
  const all = ctx.getImageData(0, 0, w, h).data;
  let sum = 0;
  let centre = 0;
  let cn = 0;
  let clipped = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const l = (0.2126 * all[i] + 0.7152 * all[i + 1] + 0.0722 * all[i + 2]) / 255;
      sum += l;
      if (l > 0.96) clipped++;
      if (x > w * 0.3 && x < w * 0.7 && y > h * 0.2 && y < h * 0.6) {
        centre += l;
        cn++;
      }
    }
  }
  return { all: sum / (w * h), centre: cn ? centre / cn : sum / (w * h), clipped: clipped / (w * h) };
}

async function settle(track, constraints) {
  try {
    await track.applyConstraints({ advanced: [constraints] });
    return true;
  } catch {
    return false;
  }
}

/**
 * @param video   the live preview
 * @param track   the camera's video track
 * @param meter   the microphone level meter ({ rms })
 * @param onStep  called with a short status while it works
 * @returns { light: 'good'|'dark'|'bright', sound: 'good'|'noisy'|'none', floor, tips: string[], adjusted: boolean }
 */
export async function calibrate({ video, track, meter, hasMic, onStep = () => {} }) {
  const tips = [];
  let adjusted = false;
  for (let i = 0; i < 20 && !video.videoWidth; i++) await wait(100);

  // 1. Let the camera handle exposure, white balance and focus by itself where it can.
  onStep('Checking the light');
  const caps = track?.getCapabilities?.() || {};
  const auto = {};
  if (caps.exposureMode?.includes('continuous')) auto.exposureMode = 'continuous';
  if (caps.whiteBalanceMode?.includes('continuous')) auto.whiteBalanceMode = 'continuous';
  if (caps.focusMode?.includes('continuous')) auto.focusMode = 'continuous';
  if (Object.keys(auto).length) adjusted = (await settle(track, auto)) || adjusted;
  await wait(400);

  let light = 'good';
  const read = () => (video.videoWidth ? brightness(video) : { all: 0.5, centre: 0.5, clipped: 0 });
  let b = read();
  // Then nudge exposure towards a well-lit face, if the camera allows it.
  const ec = caps.exposureCompensation;
  if (ec && (b.centre < 0.36 || b.centre > 0.72)) {
    const step = ec.step || 0.33;
    const want = b.centre < 0.36 ? Math.min(ec.max, (0.36 - b.centre) * 6) : Math.max(ec.min, -(b.centre - 0.72) * 6);
    if (await settle(track, { exposureCompensation: Math.round(want / step) * step })) adjusted = true;
    await wait(500);
    b = read();
  }
  if (b.centre < 0.28) {
    light = 'dark';
    tips.push('It’s a bit dark. Face a window or turn on a light in front of you.');
  } else if (b.centre > 0.82 || b.clipped > 0.25) {
    light = 'bright';
    tips.push('Very bright light behind or on you. Move so the light is soft and in front of you.');
  }

  // 2. Listen to the room for a moment, to know how loud the quiet is.
  let sound = 'none';
  let floor = 0;
  if (hasMic && meter) {
    onStep('Listening to the room');
    const levels = [];
    for (let i = 0; i < 14; i++) {
      levels.push(meter.rms());
      await wait(90);
    }
    levels.sort((x, y) => x - y);
    floor = levels[Math.floor(levels.length * 0.3)] || 0;
    sound = floor > 0.035 ? 'noisy' : 'good';
    if (sound === 'noisy') tips.push('It’s noisy here. A quieter place makes AI Auto Sync and your sound better.');
  } else tips.push('No microphone, so this take will have no sound.');

  return { light, sound, floor, tips, adjusted };
}
