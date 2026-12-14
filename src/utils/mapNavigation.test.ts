import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ARRIVAL_MESSAGE,
  ARRIVAL_THRESHOLD_METERS,
  cancelRouteState,
  clearRouteState,
  createInitialRouteState,
  evaluatePositionForRoute,
  hasArrivedAtDestination,
  reactivateRouteState,
  setRouteModeInState,
  startRouteState,
} from './mapNavigation.js';

const LUANDA_BUYER = { lat: -8.8147, lon: 13.2302 };
const STORE_500M = { lat: -8.8192, lon: 13.2302, name: 'Loja Talatona Centro' };

test('initial route state always starts clean/idle without persisted targets', () => {
  const initial = createInitialRouteState();
  assert.equal(initial.status, 'idle');
  assert.equal(initial.activeTarget, null);
  assert.equal(initial.cancelledTarget, null);
  assert.equal(initial.arrivedTargetName, null);
  assert.equal(initial.mode, 'driving');
});

test('tracing a route activates navigation when destination is beyond arrival threshold', () => {
  const initial = createInitialRouteState('driving');
  const outcome = startRouteState(initial, STORE_500M, LUANDA_BUYER);
  assert.equal(outcome.arrivedNow, false);
  assert.equal(outcome.nextState.status, 'active');
  assert.deepEqual(outcome.nextState.activeTarget, STORE_500M);
  assert.ok((outcome.distanceMeters ?? 0) > ARRIVAL_THRESHOLD_METERS);
});

test('user can cancel an active route and reactivate it whenever desired', () => {
  const initial = createInitialRouteState('walking');
  const started = startRouteState(initial, STORE_500M, LUANDA_BUYER).nextState;

  const cancelled = cancelRouteState(started);
  assert.equal(cancelled.status, 'cancelled');
  assert.equal(cancelled.activeTarget, null);
  assert.deepEqual(cancelled.cancelledTarget, STORE_500M);

  // Toggling travel mode while cancelled does NOT resurrect the route automatically
  const modeUpdate = setRouteModeInState(cancelled, 'driving');
  assert.equal(modeUpdate.shouldRedrawActiveRoute, false);
  assert.equal(modeUpdate.nextState.status, 'cancelled');

  // Reactivating draws fresh from current coordinates
  const reactivated = reactivateRouteState(modeUpdate.nextState, LUANDA_BUYER);
  assert.ok(reactivated);
  assert.equal(reactivated.arrivedNow, false);
  assert.equal(reactivated.nextState.status, 'active');
  assert.deepEqual(reactivated.nextState.activeTarget, STORE_500M);
});

test('cancelling then clearing resets everything so route never remains saved', () => {
  const started = startRouteState(createInitialRouteState(), STORE_500M, LUANDA_BUYER).nextState;
  const cancelled = cancelRouteState(started);
  const cleared = clearRouteState(cancelled);

  assert.equal(cleared.status, 'idle');
  assert.equal(cleared.activeTarget, null);
  assert.equal(cleared.cancelledTarget, null);
  assert.equal(reactivateRouteState(cleared, LUANDA_BUYER), null);
});

test('moving along route redraws until user reaches destination, then removes route and returns arrival message', () => {
  const active = startRouteState(createInitialRouteState(), STORE_500M, LUANDA_BUYER).nextState;

  // Midway point (~200m away) -> keep route active and redraw
  const midway = { lat: -8.8174, lon: 13.2302 };
  const midEval = evaluatePositionForRoute(active, midway);
  assert.equal(midEval.arrived, false);
  assert.equal(midEval.shouldClearRoute, false);
  assert.equal(midEval.shouldRedrawRoute, true);
  assert.equal(midEval.nextState.status, 'active');

  // User reaches final point (~10m away, inside 20m threshold) -> route disappears and message shows
  const arrivedCoords = { lat: -8.81912, lon: 13.2302 };
  assert.equal(hasArrivedAtDestination(arrivedCoords, STORE_500M), true);

  const arrivedEval = evaluatePositionForRoute(midEval.nextState, arrivedCoords);
  assert.equal(arrivedEval.arrived, true);
  assert.equal(arrivedEval.shouldClearRoute, true);
  assert.equal(arrivedEval.shouldRedrawRoute, false);
  assert.equal(arrivedEval.message, ARRIVAL_MESSAGE);
  assert.equal(arrivedEval.message, 'Chegou ao seu destino!!');
  assert.equal(arrivedEval.nextState.status, 'arrived');
  assert.equal(arrivedEval.nextState.activeTarget, null);
  assert.equal(arrivedEval.nextState.cancelledTarget, null);
});

test('arrival triggers immediately if user requests route while already at destination', () => {
  const initial = createInitialRouteState();
  const atStore = { lat: STORE_500M.lat, lon: STORE_500M.lon };
  const outcome = startRouteState(initial, STORE_500M, atStore);
  assert.equal(outcome.arrivedNow, true);
  assert.equal(outcome.message, 'Chegou ao seu destino!!');
  assert.equal(outcome.nextState.status, 'arrived');
  assert.equal(outcome.nextState.activeTarget, null);
});
