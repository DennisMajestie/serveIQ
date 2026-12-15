import { Injectable, signal } from '@angular/core';

/**
 * Chimes and spoken orders for the kitchen. The cook may not read well, or may
 * be too far from the screen to read it, so anything that matters is also heard.
 */
@Injectable()
export class KitchenSoundService {
  readonly muted = signal(localStorage.getItem('kds_muted') === '1');
  /** Browsers keep audio off until the page is tapped, for example after a reload. */
  readonly blocked = signal(false);
  readonly canSpeak = 'speechSynthesis' in window;

  private ctx: AudioContext | null = null;

  constructor() {
    try {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new Ctor();
      this.ctx.onstatechange = () => this.refresh();
    } catch {
      this.ctx = null;
    }
    this.refresh();
  }

  /** Call from a tap. Resuming outside one is refused by the browser. */
  unlock() {
    if (this.ctx?.state !== 'running') this.ctx?.resume().catch(() => undefined);
  }

  toggleMute() {
    this.muted.update((m) => !m);
    localStorage.setItem('kds_muted', this.muted() ? '1' : '0');
    if (this.muted()) this.stopSpeaking();
    else this.newOrder();
  }

  newOrder() {
    this.play([660, 880, 1100, 660, 880, 1100]);
  }

  hurry() {
    this.play([520, 390, 520, 390]);
  }

  /** `asked` is true when the cook tapped the speaker, which works even when muted. */
  say(text: string, asked = false) {
    if (!this.canSpeak || (this.muted() && !asked)) return;
    if (asked) speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = 'en-NG';
    speech.rate = 0.85;
    speechSynthesis.speak(speech);
  }

  close() {
    this.stopSpeaking();
    if (this.ctx) this.ctx.onstatechange = null;
    this.ctx?.close().catch(() => undefined);
  }

  private stopSpeaking() {
    if (this.canSpeak) speechSynthesis.cancel();
  }

  private refresh() {
    this.blocked.set(!!this.ctx && this.ctx.state !== 'running');
  }

  private play(notes: number[]) {
    const ctx = this.ctx;
    if (this.muted() || !ctx || ctx.state !== 'running') return;
    notes.forEach((hz, i) => {
      const at = ctx.currentTime + i * 0.2;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.5, at);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.19);
      osc.connect(gain).connect(ctx.destination);
      osc.start(at);
      osc.stop(at + 0.2);
    });
  }
}
