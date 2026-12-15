import { readProgress, updateProgress } from "./prefs.ts";

const root = document.querySelector<HTMLElement>("[data-musician]")!;
const slide = root.querySelector<SVGGElement>("[data-slide]")!;
const horn = root.querySelector<SVGSVGElement>("[data-horn]")!;
const note = root.querySelector<HTMLElement>("[data-note]")!;
const soundButton = root.querySelector<HTMLButtonElement>("[data-sound]")!;
const positions = [...root.querySelectorAll<HTMLButtonElement>("[data-position]")];
const partials = [...root.querySelectorAll<HTMLButtonElement>("[data-partial]")];

/** The fundamental of a B♭ tenor trombone with the slide closed. */
const PEDAL = 58.27;
const NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
const ORDINAL = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth"];
const reach = (p: number) => ((2 ** ((p - 1) / 12) - 1) / (2 ** (6 / 12) - 1)) * 390;

let position = 1;
let partial = 4;
let sound = readProgress().sound;
let audio: { context: AudioContext; tone: OscillatorNode; filter: BiquadFilterNode; gain: GainNode } | null = null;

const frequency = () => (PEDAL * partial) / 2 ** ((position - 1) / 12);

/** Created on the first gesture after sound is turned on, never before. */
function voice() {
  if (audio) return audio;
  const context = new AudioContext();
  const tone = context.createOscillator();
  const amounts = new Float32Array([0, 1, 0.8, 0.62, 0.45, 0.32, 0.2, 0.12, 0.07]);
  tone.setPeriodicWave(context.createPeriodicWave(new Float32Array(amounts.length), amounts));
  tone.frequency.value = frequency();
  const filter = context.createBiquadFilter();
  filter.type = "lowpass";
  const gain = context.createGain();
  gain.gain.value = 0;
  tone.connect(filter).connect(gain).connect(context.destination);
  tone.start();
  audio = { context, tone, filter, gain };
  return audio;
}

function play(slur: boolean) {
  if (!sound) return;
  const { context, tone, filter, gain } = voice();
  void context.resume();
  const now = context.currentTime;
  const hz = frequency();
  // Moving the slide glides between notes. Changing harmonics jumps.
  tone.frequency.cancelScheduledValues(now);
  tone.frequency.setTargetAtTime(hz, now, slur ? 0.11 : 0.008);
  filter.frequency.cancelScheduledValues(now);
  filter.frequency.setTargetAtTime(Math.min(5200, hz * 7), now, 0.05);
  filter.frequency.setTargetAtTime(hz * 2.5, now + 0.5, 0.3);
  gain.gain.cancelScheduledValues(now);
  gain.gain.setTargetAtTime(0.15, now, 0.03);
  gain.gain.setTargetAtTime(0, now + 0.85, 0.14);
}

function describe() {
  const hz = frequency();
  const midi = 69 + 12 * Math.log2(hz / 440);
  const nearest = Math.round(midi);
  const cents = Math.round((midi - nearest) * 100);
  const tuning = Math.abs(cents) < 3 ? "in tune with a piano" : `${Math.abs(cents)} cents ${cents < 0 ? "flat of" : "sharp of"} a piano`;
  note.textContent = `${ORDINAL[partial]} harmonic, slide in position ${position}: ${NAMES[nearest % 12]}${Math.floor(nearest / 12) - 1}, about ${Math.round(hz)} Hz, ${tuning}.`;
}

function setPosition(next: number) {
  if (next === position) return;
  position = next;
  slide.style.transform = `translateX(${reach(position)}px)`;
  horn.setAttribute("aria-label", `A trombone with its slide in position ${position}`);
  for (const b of positions) b.setAttribute("aria-pressed", String(Number(b.dataset.position) === position));
  for (const stop of root.querySelectorAll<HTMLElement>("[data-stop]")) stop.classList.toggle("is-on", Number(stop.dataset.stop) === position);
  describe();
  play(true);
}

for (const button of positions) button.addEventListener("click", () => setPosition(Number(button.dataset.position)));
for (const button of partials) {
  button.addEventListener("click", () => {
    partial = Number(button.dataset.partial);
    for (const b of partials) b.setAttribute("aria-pressed", String(b === button));
    describe();
    play(false);
  });
}

// Drag anywhere on the horn; it settles on the nearest position.
let dragging = false;
const follow = (event: PointerEvent) => {
  const box = horn.getBoundingClientRect();
  const x = ((event.clientX - box.left) / box.width) * 1060 - 604;
  const closest = [1, 2, 3, 4, 5, 6, 7].reduce((best, p) => (Math.abs(reach(p) - x) < Math.abs(reach(best) - x) ? p : best));
  setPosition(closest);
};
horn.addEventListener("pointerdown", (event) => {
  dragging = true;
  horn.setPointerCapture(event.pointerId);
  follow(event);
});
horn.addEventListener("pointermove", (event) => dragging && follow(event));
for (const end of ["pointerup", "pointercancel"] as const) horn.addEventListener(end, () => { dragging = false; });

function showSound() {
  soundButton.setAttribute("aria-pressed", String(sound));
  soundButton.querySelector("span")!.textContent = sound ? "Sound is on" : "Turn sound on";
}
soundButton.addEventListener("click", () => {
  sound = !sound;
  updateProgress({ sound });
  showSound();
  if (sound) play(false);
  else audio?.gain.gain.setTargetAtTime(0, audio.context.currentTime, 0.02);
});

// ── Three against two ────────────────────────────────────

const beats = [...root.querySelectorAll<HTMLElement>("[data-beat]")];
const player = root.querySelector<HTMLButtonElement>("[data-play-rhythm]")!;
player.addEventListener("click", () => {
  const bar = 2400;
  player.disabled = true;
  const context = sound ? voice().context : null;
  void context?.resume();
  for (const beat of beats) {
    const at = Number(beat.dataset.beat) * bar;
    const three = beat.closest(".row") === beats[0]!.closest(".row");
    setTimeout(() => {
      beat.classList.add("is-struck");
      setTimeout(() => beat.classList.remove("is-struck"), 260);
      if (!context) return;
      const tap = context.createOscillator();
      const level = context.createGain();
      tap.frequency.value = three ? 660 : 440; // Also three against two.
      level.gain.setValueAtTime(0.14, context.currentTime);
      level.gain.exponentialRampToValueAtTime(0.001, context.currentTime + 0.16);
      tap.connect(level).connect(context.destination);
      tap.start();
      tap.stop(context.currentTime + 0.18);
    }, at);
  }
  setTimeout(() => { player.disabled = false; }, bar);
});

document.addEventListener("lenschange", () => audio?.gain.gain.setTargetAtTime(0, audio.context.currentTime, 0.02));
describe();
showSound();
