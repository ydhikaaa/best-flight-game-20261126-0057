// config.js — names, numbers and colours for Kestrel Run.
// Everything tunable about the valley, the aeroplane and the mission lives
// here so the other files stay about behaviour, not constants.

export const GAME_TITLE = 'KESTREL RUN';
export const GAME_SUBTITLE = 'Valley Circuit — the Kestrel Field airmail trial';
export const PLANE_NAME = 'K-1 Kestrel';
export const FIELD_NAME = 'Kestrel Field';

export const WORLD_SIZE = 7200;          // the valley is a square, metres
export const RING_COUNT = 8;
export const RING_RADIUS = 27;            // metres; fly through the hoop

export const PLANE = {
  maxThrust: 6.9,                         // m/s^2 at full throttle
  dragK: 0.0038,                          // quadratic drag coefficient
  rollFriction: 0.4,                      // m/s^2 while rolling on the strip
  stallClean: 23.5,                       // m/s
  stallFlaps: 18.5,                       // m/s with flaps down
  maxPitch: 24,                           // degrees nose up
  minPitch: -30,                          // degrees nose down
  maxRoll: 64,                            // degrees of bank
  fuelStart: 100,
  fuelBurnBase: 0.1,                      // per second, engine idling
  fuelBurnThrottle: 0.24,                 // per second at full throttle
};

export const RUNWAY = {
  cx: 3600,                               // centre of the strip, world metres
  cy: 1250,
  heading: 0,                             // degrees; the strip runs north
  length: 950,
  width: 42,
};

export const START = { x: 3600, y: 830, heading: 0 };

export const MS_TO_KT = 1.94384;
export const M_TO_FT = 3.28084;

export const COLORS = {
  skyTop: '#2e6db4',
  skyMid: '#7db3e0',
  skyLow: '#cfe6f2',
  haze: 'rgba(207,230,242,0.55)',
  sea: '#2b6f9e',
  seaDeep: '#1f5a85',
  sand: '#d9c48d',
  grassBase: '#79a85b',
  fieldPalette: ['#86b364', '#749c4e', '#a9bd6a', '#c2b280', '#8fae56', '#b5a06b', '#6f9a4b', '#97b96e'],
  ploughed: '#8a6b4a',
  river: '#3d84b8',
  riverBank: '#c9bd93',
  forest: '#3f7038',
  tree: '#2f6130',
  townWall: ['#b09a80', '#9c8b78', '#c0aa90', '#8f8578', '#b5a58e'],
  townRoof: ['#7a4a3a', '#5d6670', '#84604c', '#4f5a63', '#75584a'],
  road: '#6d6d6d',
  runway: '#4c4f52',
  runwayMark: '#f2f2ea',
  mountain: '#7e93a8',
  mountainFar: '#9db4c6',
  cloud: 'rgba(255,255,255,0.88)',
  ringNext: '#ffb52e',
  ringTodo: '#57c8e8',
  ringDone: '#69d66f',
  planeBody: '#f3ead8',
  planeTrim: '#c33d2e',
  planeGlass: '#18242f',
  hudPanel: 'rgba(8,16,22,0.62)',
  hudEdge: 'rgba(140,220,255,0.35)',
  hudText: '#cfeeff',
  hudAmber: '#ffcf6e',
  hudGreen: '#8dff9a',
  hudRed: '#ff7a6e',
};
