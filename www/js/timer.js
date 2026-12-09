// The timer engine.
//
// Rules (see CLAUDE.md, "Timer accuracy"):
// - The timer never counts ticks. It only remembers WHEN the current step started
//   (a performance.now() timestamp) and calculates everything else from the clock.
// - positionAt(now) only reads: it never changes the timer. The screen calls it to redraw.
// - Because everything is calculated from timestamps, the timer is automatically
//   correct when the app comes back from the background.
//
// "now" is always a performance.now() value in milliseconds.

export class Timer {
  constructor(steps) {
    this.steps = steps;
    this.index = 0;          // the step where we are "anchored"
    this.running = false;
    this.startedAt = 0;      // while running: time when step `index` started
    this.pausedElapsed = 0;  // while paused: seconds already done in step `index`
  }

  // Where are we at time `now`? Returns { index, elapsed, finished }.
  // Timed steps follow each other automatically; a button step waits (counts up)
  // until the button is pressed.
  positionAt(now) {
    let index = this.index;
    let elapsed = this.running ? (now - this.startedAt) / 1000 : this.pausedElapsed;

    while (index < this.steps.length) {
      const duration = this.steps[index].duration;
      if (duration === null || elapsed < duration) break;
      elapsed -= duration;
      index += 1;
    }

    const finished = index >= this.steps.length;
    return { index, elapsed: finished ? 0 : elapsed, finished };
  }

  // Moves the anchor to the current position (used before every change).
  anchor(now) {
    const pos = this.positionAt(now);
    this.index = pos.index;
    this.pausedElapsed = pos.elapsed;
    this.startedAt = now - pos.elapsed * 1000;
    return pos;
  }

  isFinished(now) {
    return this.positionAt(now).finished;
  }

  play(now) {
    if (this.running || this.isFinished(now)) return;
    this.startedAt = now - this.pausedElapsed * 1000;
    this.running = true;
  }

  pause(now) {
    if (!this.running) return;
    this.anchor(now);
    this.running = false;
  }

  // The "Done" button of a button step: go to the next step right now.
  pressButton(now) {
    if (!this.running) return false;
    const pos = this.anchor(now);
    if (pos.finished || this.steps[pos.index].kind !== "button") return false;
    this.index = pos.index + 1;
    this.startedAt = now;
    this.pausedElapsed = 0;
    return true;
  }

  // ----- Jumping (only while paused) -----

  goTo(index) {
    if (this.running) return;
    this.index = Math.max(0, Math.min(index, this.steps.length));
    this.pausedElapsed = 0;
  }

  // <<|  beginning of the session
  toStart() {
    this.goTo(0);
  }

  // <|  like a video player: back to the beginning of this step,
  //     or to the previous step if we are already (almost) at the beginning
  back() {
    if (this.running) return;
    if (this.pausedElapsed >= 1 || this.index === 0) {
      this.pausedElapsed = 0;
    } else {
      this.goTo(this.index - 1);
    }
  }

  // |>  next step
  next() {
    this.goTo(this.index + 1);
  }

  // |>>  end of the session
  toEnd() {
    this.goTo(this.steps.length);
  }

  // ----- Sounds -----

  // All beeps from now until the next button step (or the end), with their exact times.
  // They are planned in advance so they play on time, even if the screen is not redrawn.
  // type: "tick" (last seconds), "change" (new step starts), "end" (session finished),
  //       and with breathSound also "inhale" / "exhale" (with their length in seconds).
  // "change" and "end" also tell which step starts (`index`; the end is steps.length).
  upcomingBeeps(now, countdownSeconds, breathSound = false) {
    if (!this.running) return [];
    const pos = this.positionAt(now);
    if (pos.finished) return [];

    const beeps = [];
    let stepStart = now - pos.elapsed * 1000;

    for (let i = pos.index; i <= this.steps.length; i++) {
      if (i === this.steps.length) {
        beeps.push({ at: stepStart, type: "end", index: i });
        break;
      }
      const step = this.steps[i];
      if (i > pos.index) beeps.push({ at: stepStart, type: "change", index: i });
      if (step.duration === null) break; // button step: we don't know when it ends

      // breathing sound: one "inhale" and one "exhale" sound per breath
      if (breathSound && step.kind === "breath") {
        const oneBreath = (step.inhale + step.exhale) * 1000;
        for (let c = 0; c < step.cycles; c++) {
          const breathStart = stepStart + c * oneBreath;
          beeps.push({ at: breathStart, type: "inhale", length: step.inhale });
          beeps.push({ at: breathStart + step.inhale * 1000, type: "exhale", length: step.exhale });
        }
      }

      for (let s = countdownSeconds; s >= 1; s--) {
        if (step.duration - s > 0) {
          beeps.push({ at: stepStart + (step.duration - s) * 1000, type: "tick" });
        }
      }
      stepStart += step.duration * 1000;
    }

    return beeps.filter((beep) => beep.at >= now - 20);
  }
}
