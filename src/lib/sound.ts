"use client";

import type { NotificationType } from "@/lib/database.types";

export interface SoundSettings { master: boolean; assignment: boolean; chat: boolean; revision: boolean }
export const DEFAULT_SOUNDS: SoundSettings = { master: true, assignment: true, chat: true, revision: true };
const KEY = "qcd-sound-settings";

export function loadSounds(): SoundSettings {
  try { return { ...DEFAULT_SOUNDS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return DEFAULT_SOUNDS; }
}
export function saveSounds(s: SoundSettings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

let ctx: AudioContext | null = null;
function beep(times: number) {
  try {
    ctx ??= new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === "suspended") void ctx.resume();
    for (let i = 0; i < times; i++) {
      const t = ctx.currentTime + i * 0.24;
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.frequency.value = i === 0 ? 880 : 1046;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain); gain.connect(ctx.destination);
      osc.start(t); osc.stop(t + 0.2);
    }
  } catch { /* audio unavailable — stay silent */ }
}

/** New work = two beeps, everything else = one. Never plays if the user turned it off. */
export function playNotificationSound(type: NotificationType) {
  const s = loadSounds();
  if (!s.master) return;
  if (type === "work_assigned") { if (s.assignment) beep(2); return; }
  if (type === "message" || type === "group_message") { if (s.chat) beep(1); return; }
  if (type === "revision_requested") { if (s.revision) beep(1); return; }
  beep(1);
}
