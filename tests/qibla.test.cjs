const test=require('node:test');
const assert=require('node:assert/strict');
const {
  directionToKaaba, magneticDeclination, headingFromSensors, unwrapHeading, isAligned,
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
test('magnetic readings are corrected from local magnetic north to true north offline',()=>{
  const date = new Date('2026-12-08T00:00:00Z');
  const vancouver = magneticDeclination({ latitude: 49.28, longitude: -123.12 }, date);
  const london = magneticDeclination({ latitude: 51.5074, longitude: -0.1278 }, date);
  assert.ok(vancouver > 14 && vancouver < 17);
  assert.ok(london > 0 && london < 3);
  const gravity = { x: 0, y: 0, z: 1 };
  const field = { x: 25*Math.sin(Math.PI/18), y: 25*Math.cos(Math.PI/18), z: -40 };
  assert.ok(Math.abs(headingFromSensors(gravity, field, vancouver).heading - (vancouver - 10)) < 0.00001);
  assert.ok(Math.abs(headingFromSensors(gravity, field, london).heading - (350 + london)) < 0.00001);
  assert.equal(headingFromSensors(gravity, field, null), null);
  assert.equal(headingFromSensors(gravity, null, london), null);
});
test('cardinal headings agree on Android and iOS and compensate for device tilt',()=>{
  for (const [heading, x, y] of [[0,0,25],[90,-25,0],[180,0,-25],[270,25,0]]) {
    const field = {x,y,z:-40};
    assert.deepEqual(headingFromSensors({x:0,y:0,z:1},field,0), {heading,usable:true});
    assert.deepEqual(headingFromSensors({x:0,y:0,z:-1},field,0,true), {heading,usable:true});
  }
  const tilt = Math.PI/6;
  const sin = Math.sin(tilt), cos = Math.cos(tilt);
  const field = {x:0,y:25*cos-40*sin,z:-25*sin-40*cos};
  assert.deepEqual(headingFromSensors({x:0,y:sin,z:cos},field,0), {heading:0,usable:true});
});
test('sensor interference or unsuitable orientation cannot confirm alignment',()=>{
  const gravity = {x:0,y:0,z:1};
  assert.deepEqual(headingFromSensors(gravity,{x:0,y:0,z:40},0),{heading:null,usable:false});
  assert.deepEqual(headingFromSensors(gravity,{x:0,y:80,z:75},0),{heading:0,usable:false});
  assert.deepEqual(headingFromSensors({x:0,y:1,z:0},{x:0,y:25,z:-40},0),{heading:null,usable:false});
});
test('alignment wraps through north, requires a usable heading, and resists boundary jitter',()=>{
  assert.equal(isAligned(2, 358, true), true);
  assert.equal(isAligned(2, 358, false), false);
  assert.equal(isAligned(2, 356, true), false);
  assert.equal(isAligned(2, 356, true, true), true);
  assert.equal(isAligned(2, 353, true, true), false);
  assert.equal(isAligned(null, 353, true, true), false);
});
