// Pure stereo-meter model: dBFS readings in, smoothed bar/peak-hold positions out.
export const METER_FLOOR = -60;
export const METER_HOT = -1;
const FALL_DB = 1.4, HOLD_FRAMES = 45, HOLD_FALL_DB = 0.6;

export const dbToFraction = db => Math.min(1, Math.max(0, (db - METER_FLOOR) / -METER_FLOOR));
export const createMeterState = () => ({ channels: [0, 1].map(() => ({ level: METER_FLOOR, hold: METER_FLOOR, holdFrames: 0 })) });

// readings: [{ rms, peak }, { rms, peak }] or null to decay towards silence. Returns true while anything is still moving.
export function stepMeter(meter, readings) {
  let moving = false;
  meter.channels.forEach((channel, index) => {
    const incoming = readings ? Math.max(readings[index].peak, readings[index].rms) : METER_FLOOR;
    channel.level = incoming >= channel.level ? incoming : Math.max(incoming, channel.level - FALL_DB);
    if (channel.level >= channel.hold) { channel.hold = channel.level; channel.holdFrames = HOLD_FRAMES; }
    else if (channel.holdFrames > 0) channel.holdFrames--;
    else channel.hold = Math.max(channel.level, channel.hold - HOLD_FALL_DB);
    if (channel.level > METER_FLOOR || channel.hold > METER_FLOOR) moving = true;
  });
  return moving;
}
