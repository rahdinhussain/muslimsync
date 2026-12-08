const test=require('node:test');
const assert=require('node:assert/strict');
const {
  directionToKaaba, magneticDeclination, trueHeadingFromSample, unwrapHeading, isAligned,
}=require('../src/utils/qibla.cjs');
// Independent reference: project the Kaaba's Earth-centred unit vector onto
// each city's local east/north basis. Distances use the spherical dot product.
const cities=[
  ['Vancouver',49.28,-123.12,16.651466,11973954],['Dhaka',23.8103,90.4125,277.567131,5171960],
  ['Jakarta',-6.2088,106.8456,295.151736,7920138],['Sydney',-33.8688,151.2093,277.499589,13236274],
  ['London',51.5074,-0.1278,118.987219,4793782],['New York',40.7128,-74.006,58.481701,10306321],
  ['Suva',-18.14,178.44,281.894789,15681456]
];
for(const [city,lat,lon,bearing,distance] of cities)test('Qibla bearing and distance in '+city,()=>{
  const fix=directionToKaaba(lat,lon);
  assert.ok(Math.abs(fix.bearing-bearing)<0.00001);
  assert.ok(Math.abs(fix.distance-distance)<1);
});
test('no arbitrary bearing at the Kaaba, antipode, or exact poles',()=>{
  for(const [lat,lon] of [[21.4225,39.8262],[-21.4225,-140.1738],[90,0],[-90,35]])assert.equal(directionToKaaba(lat,lon).bearing,null);
  assert.equal(directionToKaaba(91,0),null);assert.equal(directionToKaaba(0,NaN),null);
});
test('heading crosses true north on the short arc and reaches the last measurement',()=>{
  assert.equal(unwrapHeading(null, 359), 359);
  assert.equal(unwrapHeading(359, 1), 361);
  assert.equal(unwrapHeading(1, 359), -1);
  assert.equal(unwrapHeading(721, 359), 719);
});
test('native true heading wins and magnetic readings use offline local declination',()=>{
  const date = new Date('2026-12-08T00:00:00Z');
  const vancouver = magneticDeclination({ latitude: 49.28, longitude: -123.12 }, date);
  const london = magneticDeclination({ latitude: 51.5074, longitude: -0.1278 }, date);
  assert.ok(vancouver > 14 && vancouver < 17);
  assert.ok(london > 0 && london < 3);
  assert.equal(trueHeadingFromSample({trueHeading: 45, magHeading: 20}, vancouver), 45);
  assert.equal(trueHeadingFromSample({trueHeading: -4, magHeading: 20}, vancouver), 356);
  const sample = {trueHeading: -1, magHeading: 350};
  assert.ok(trueHeadingFromSample(sample, vancouver) > 4);
  assert.ok(trueHeadingFromSample(sample, vancouver) < 7);
  assert.ok(trueHeadingFromSample(sample, london) > 350);
  assert.equal(trueHeadingFromSample(sample, null), null);
  assert.equal(trueHeadingFromSample({trueHeading: -1, magHeading: -1}, vancouver), null);
});
test('alignment wraps through north, requires calibration, and resists boundary jitter',()=>{
  assert.equal(isAligned(2, 358, 2), true);
  assert.equal(isAligned(2, 358, 1), false);
  assert.equal(isAligned(2, 356, 3), false);
  assert.equal(isAligned(2, 356, 3, true), true);
  assert.equal(isAligned(2, 353, 3, true), false);
  assert.equal(isAligned(null, 353, 3, true), false);
});
