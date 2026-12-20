export class AlarmChime {
  constructor() {
    this._ctx = null;
    this._timerId = null;
    this._looping = false;
  }

  unlock() {
    if (typeof window === 'undefined') {
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      return;
    }
    if (!this._ctx) {
      this._ctx = new AudioCtx();
    }
    if (this._ctx.state === 'suspended') {
      this._ctx.resume().catch(() => {});
    }
  }

  playOnce() {
    this.unlock();
    if (!this._ctx) {
      return;
    }
    const now = this._ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5, E5, G5 warm kitchen chime
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.14;
      const osc = this._ctx.createOscillator();
      const gain = this._ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);

      osc.connect(gain);
      gain.connect(this._ctx.destination);
      osc.start(start);
      osc.stop(start + 0.7);
    });
  }

  startLoop() {
    if (this._looping) {
      return;
    }
    this._looping = true;
    this.playOnce();
    this._timerId = setInterval(() => {
      if (this._looping) {
        this.playOnce();
      }
    }, 2200);
  }

  stop() {
    this._looping = false;
    if (this._timerId !== null) {
      clearInterval(this._timerId);
      this._timerId = null;
    }
  }

  isLooping() {
    return this._looping;
  }
}

export class VoiceSpeaker {
  constructor() {
    this.enabled = true;
  }

  isSupported() {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  speak(text) {
    if (!this.enabled || !this.isSupported() || !text) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.02;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore speech synthesis errors in restricted environments
    }
  }

  stop() {
    if (!this.isSupported()) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }
}
