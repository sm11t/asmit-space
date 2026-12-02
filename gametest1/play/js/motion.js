/**
 * The motion of something that spins and then comes to rest on a chosen stop:
 * a reel (measured in symbols) or the dial (measured in degrees).
 *
 * `travel` only ever grows. The owner turns it into a picture. Because the
 * motion is continuous, whatever scrolls past is the real strip in its real
 * order: nothing is swapped in while it spins.
 *
 *   start(speed)            spin freely at `speed` units per second
 *   stopAt(phase, seconds)  come to rest in `seconds`, with travel ≡ phase (mod period)
 *   slam(phase, seconds)    the same, but straight away and without the run-up
 *   update(dt)              advance; returns true on the frame it comes to rest
 */

// Ease-out with a small overshoot ("back"). f(0) = 0, f(1) = 1, f'(0) = BACK + 3.
const ease = (u, back) => 1 + (back + 1) * (u - 1) ** 3 + back * (u - 1) ** 2;

export class SpinMotion {
  constructor({ period, landDistance, back = 1, accel = 0.14 }) {
    this.period = period;
    this.landDistance = landDistance; // units covered while slowing down
    this.back = back; // overshoot of the landing; 0 for none
    this.accel = accel; // seconds to reach full speed
    this.travel = 0;
    this.speed = 0;
    this.phase = 'rest'; // rest | spin | land
    this.cruise = 0;
    this.landAt = null; // travel at which the landing begins
    this.land = null; // { from, distance, duration, elapsed, back }
  }

  get moving() {
    return this.phase !== 'rest';
  }

  /** Forget the distance covered so far. Only when at rest. */
  reset() {
    this.travel = 0;
    this.speed = 0;
    this.phase = 'rest';
    this.landAt = null;
    this.land = null;
  }

  start(speed) {
    this.phase = 'spin';
    this.cruise = speed;
    this.landAt = null;
    this.land = null;
  }

  /** Smallest distance >= min that ends on `phase`. */
  distanceTo(phase, min) {
    let d = (((phase - this.travel) % this.period) + this.period) % this.period;
    while (d < min) d += this.period;
    return d;
  }

  stopAt(phase, seconds) {
    if (this.phase === 'rest') this.start(this.cruise || 1);
    const slope = this.back + 3;
    const land = this.landDistance;
    // The distance closest to "keep the current speed for `seconds`" that ends on the stop.
    // (The landing covers `land` units in the time cruising would cover land * slope.)
    const nominal = Math.max(this.cruise * seconds - land * (slope - 1), land + 1);
    const distance = this.distanceTo(phase, Math.max(land + 0.5, nominal - this.period / 2));
    // Run at one steady speed so that run-up plus landing take exactly `seconds`:
    //   run-up: (distance - land) / v      landing: land * slope / v
    const v = (distance - land + land * slope) / seconds;
    this.speed = v;
    this.cruise = v;
    this.landAt = this.travel + distance - land;
    this.land = { from: this.landAt, distance: land, duration: (land * slope) / v, elapsed: 0, back: this.back };
    this.phase = 'spin';
  }

  slam(phase, seconds) {
    const distance = this.distanceTo(phase, Math.min(this.landDistance, this.period * 0.04) + 0.5);
    this.land = { from: this.travel, distance, duration: seconds, elapsed: 0, back: 0.6 };
    this.landAt = this.travel;
    this.phase = 'land';
  }

  update(dt) {
    if (this.phase === 'spin') {
      if (this.speed < this.cruise) this.speed = Math.min(this.cruise, this.speed + (this.cruise / this.accel) * dt);
      else this.speed = this.cruise;
      this.travel += this.speed * dt;
      if (this.landAt !== null && this.travel >= this.landAt) {
        // Carry the part of this frame that fell past the hand-over into the landing.
        this.land.elapsed = (this.travel - this.landAt) / Math.max(this.speed, 1e-6);
        this.phase = 'land';
        return this.#landStep(0);
      }
      return false;
    }
    if (this.phase === 'land') return this.#landStep(dt);
    return false;
  }

  #landStep(dt) {
    const land = this.land;
    land.elapsed += dt;
    const u = Math.min(1, land.elapsed / land.duration);
    this.travel = land.from + land.distance * ease(u, land.back);
    if (u < 1) return false;
    this.travel = land.from + land.distance;
    this.speed = 0;
    this.phase = 'rest';
    this.landAt = null;
    this.land = null;
    return true;
  }
}
