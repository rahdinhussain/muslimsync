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

function headingFromSensors(gravity, magnetic, declination, invertGravity = false) {
  if (!gravity || !magnetic || !Number.isFinite(declination)) return null;
  const magnitude = Math.hypot(gravity.x, gravity.y, gravity.z);
  const field = Math.hypot(magnetic.x, magnetic.y, magnetic.z);
  if (!Number.isFinite(magnitude) || !Number.isFinite(field) || magnitude < 0.1) return null;

  // Android measures up at rest. Core Motion measures gravity toward Earth's center.
  const unit = (invertGravity ? -1 : 1) / magnitude;
  const upX = gravity.x * unit, upY = gravity.y * unit, upZ = gravity.z * unit;
  if (upZ < 0.35) return { heading: null, usable: false };

  // Form the same east and north vectors as Android's rotation matrix. Ignore
  // the vertical component of the magnetic field when projecting the heading.
  const eastX = magnetic.y * upZ - magnetic.z * upY;
  const eastY = magnetic.z * upX - magnetic.x * upZ;
  const eastZ = magnetic.x * upY - magnetic.y * upX;
  const horizontal = Math.hypot(eastX, eastY, eastZ);
  if (horizontal < 2) return { heading: null, usable: false };
  const northY = upZ * eastX - upX * eastZ;
  return {
    heading: wrap(degrees(Math.atan2(eastY, northY)) + declination),
    usable: horizontal >= 6 && field >= 15 && field <= 100 && magnitude >= 0.8 && magnitude <= 1.2,
  };
}

const headingOffset = (target, heading) => wrap(target - heading + 180) - 180;

function unwrapHeading(previous, measurement) {
  return previous == null ? measurement : measurement + 360 * Math.round((previous - measurement) / 360);
}

function isAligned(bearing, heading, usable, wasAligned = false) {
  return bearing != null && heading != null && usable &&
    Math.abs(headingOffset(bearing, heading)) <= (wasAligned ? 8 : 5);
}

module.exports = {
  directionToKaaba, magneticDeclination, headingFromSensors, unwrapHeading, isAligned, wrap,
};
