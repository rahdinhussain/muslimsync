const geomagnetism = require('geomagnetism');

const radians = n => n * Math.PI / 180;
const degrees = n => n * 180 / Math.PI;
const wrap = angle => (angle % 360 + 360) % 360;
const latitude = radians(21.4225), longitude = 39.8262;

function directionToKaaba(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180) return null;
  const phi = radians(lat), delta = radians(longitude-lon);
  const east = Math.sin(delta)*Math.cos(latitude);
  const north = Math.cos(phi)*Math.sin(latitude)-Math.sin(phi)*Math.cos(latitude)*Math.cos(delta);
  const dot = Math.sin(phi)*Math.sin(latitude)+Math.cos(phi)*Math.cos(latitude)*Math.cos(delta);
  const distance = 6371008.8*Math.atan2(Math.hypot(north,east),dot);
  // At the destination or the exact antipode the initial direction is undefined.
  const bearing = distance<20 || Math.abs(lat)===90 || Math.hypot(east,north)<1e-10 ? null : wrap(degrees(Math.atan2(east,north)));
  return {bearing,distance};
}
function magneticDeclination({latitude, longitude, altitude}, date = new Date()) {
  try {
    const heightKm = Number.isFinite(altitude) ? altitude / 1000 : 0;
    const { decl } = geomagnetism.model(date).point([latitude, longitude, heightKm]);
    return Number.isFinite(decl) ? decl : null;
  } catch {
    return null;
  }
}

function trueHeadingFromSample({trueHeading, magHeading}, declination) {
  // Expo uses -1 when true north is unavailable. A westward Android correction
  // can otherwise produce a negative true heading, which still wraps normally.
  if (Number.isFinite(trueHeading) && trueHeading !== -1) return wrap(trueHeading);
  if (Number.isFinite(magHeading) && magHeading >= 0 && Number.isFinite(declination)) {
    return wrap(magHeading + declination);
  }
  return null;
}

const headingOffset = (target, heading) => wrap(target - heading + 180) - 180;

function unwrapHeading(previous, measurement) {
  return previous == null ? measurement : measurement + 360 * Math.round((previous - measurement) / 360);
}

function isAligned(bearing, heading, accuracy, wasAligned = false) {
  return bearing != null && accuracy >= 2 &&
    Math.abs(headingOffset(bearing, heading)) <= (wasAligned ? 8 : 5);
}

module.exports = {
  directionToKaaba, magneticDeclination, trueHeadingFromSample, unwrapHeading, isAligned, wrap,
};
