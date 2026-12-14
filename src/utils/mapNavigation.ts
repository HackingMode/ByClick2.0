import { calculateHaversineKm } from './vitrineGeo.js';

export const ARRIVAL_THRESHOLD_METERS = 20;
export const ARRIVAL_MESSAGE = 'Chegou ao seu destino!!';

export type RouteMode = 'driving' | 'walking';
export type RouteStatus = 'idle' | 'active' | 'cancelled' | 'arrived';

export interface RouteCoords {
  lat: number;
  lon: number;
}

export interface RouteTarget {
  lat: number;
  lon: number;
  name: string;
}

export interface RouteNavigationState {
  status: RouteStatus;
  activeTarget: RouteTarget | null;
  cancelledTarget: RouteTarget | null;
  arrivedTargetName: string | null;
  mode: RouteMode;
}

export interface StartRouteOutcome {
  nextState: RouteNavigationState;
  arrivedNow: boolean;
  distanceMeters: number | null;
  message: string | null;
}

export interface PositionRouteEvaluation {
  nextState: RouteNavigationState;
  arrived: boolean;
  shouldClearRoute: boolean;
  shouldRedrawRoute: boolean;
  distanceMeters: number | null;
  message: string | null;
}

export function createInitialRouteState(mode: RouteMode = 'driving'): RouteNavigationState {
  return {
    status: 'idle',
    activeTarget: null,
    cancelledTarget: null,
    arrivedTargetName: null,
    mode: mode === 'walking' ? 'walking' : 'driving',
  };
}

export function computeDistanceMeters(
  from: RouteCoords | null | undefined,
  to: RouteCoords | null | undefined
): number | null {
  if (!from || !to) return null;
  if (
    !Number.isFinite(Number(from.lat)) ||
    !Number.isFinite(Number(from.lon)) ||
    !Number.isFinite(Number(to.lat)) ||
    !Number.isFinite(Number(to.lon))
  ) {
    return null;
  }
  const km = calculateHaversineKm(Number(from.lat), Number(from.lon), Number(to.lat), Number(to.lon));
  if (km === null) return null;
  return Math.max(0, Math.round(km * 1000));
}

export function hasArrivedAtDestination(
  currentCoords: RouteCoords | null | undefined,
  targetCoords: RouteCoords | null | undefined,
  thresholdMeters: number = ARRIVAL_THRESHOLD_METERS
): boolean {
  const distanceMeters = computeDistanceMeters(currentCoords, targetCoords);
  if (distanceMeters === null) return false;
  const safeThreshold = Math.max(1, Number(thresholdMeters) || ARRIVAL_THRESHOLD_METERS);
  return distanceMeters <= safeThreshold;
}

export function startRouteState(
  state: RouteNavigationState,
  target: RouteTarget,
  currentCoords: RouteCoords | null | undefined,
  thresholdMeters: number = ARRIVAL_THRESHOLD_METERS
): StartRouteOutcome {
  const normalizedTarget: RouteTarget = {
    lat: Number(target.lat),
    lon: Number(target.lon),
    name: String(target.name || 'Loja').trim() || 'Loja',
  };

  const distanceMeters = computeDistanceMeters(currentCoords, normalizedTarget);
  if (distanceMeters !== null && hasArrivedAtDestination(currentCoords, normalizedTarget, thresholdMeters)) {
    return {
      nextState: {
        status: 'arrived',
        activeTarget: null,
        cancelledTarget: null,
        arrivedTargetName: normalizedTarget.name,
        mode: state.mode,
      },
      arrivedNow: true,
      distanceMeters,
      message: ARRIVAL_MESSAGE,
    };
  }

  return {
    nextState: {
      status: 'active',
      activeTarget: normalizedTarget,
      cancelledTarget: null,
      arrivedTargetName: null,
      mode: state.mode,
    },
    arrivedNow: false,
    distanceMeters,
    message: null,
  };
}

export function cancelRouteState(state: RouteNavigationState): RouteNavigationState {
  if (state.status !== 'active' || !state.activeTarget) {
    return state;
  }
  return {
    status: 'cancelled',
    activeTarget: null,
    cancelledTarget: state.activeTarget,
    arrivedTargetName: null,
    mode: state.mode,
  };
}

export function reactivateRouteState(
  state: RouteNavigationState,
  currentCoords: RouteCoords | null | undefined,
  thresholdMeters: number = ARRIVAL_THRESHOLD_METERS
): StartRouteOutcome | null {
  if (state.status !== 'cancelled' || !state.cancelledTarget) {
    return null;
  }
  return startRouteState(state, state.cancelledTarget, currentCoords, thresholdMeters);
}

export function clearRouteState(state: RouteNavigationState): RouteNavigationState {
  return createInitialRouteState(state.mode);
}

export function setRouteModeInState(
  state: RouteNavigationState,
  mode: RouteMode
): { nextState: RouteNavigationState; shouldRedrawActiveRoute: boolean } {
  const normalizedMode: RouteMode = mode === 'walking' ? 'walking' : 'driving';
  const nextState: RouteNavigationState = {
    ...state,
    mode: normalizedMode,
  };
  return {
    nextState,
    shouldRedrawActiveRoute: nextState.status === 'active' && nextState.activeTarget !== null,
  };
}

export function evaluatePositionForRoute(
  state: RouteNavigationState,
  currentCoords: RouteCoords | null | undefined,
  thresholdMeters: number = ARRIVAL_THRESHOLD_METERS
): PositionRouteEvaluation {
  if (state.status !== 'active' || !state.activeTarget || !currentCoords) {
    return {
      nextState: state,
      arrived: false,
      shouldClearRoute: false,
      shouldRedrawRoute: false,
      distanceMeters: null,
      message: null,
    };
  }

  const distanceMeters = computeDistanceMeters(currentCoords, state.activeTarget);
  if (hasArrivedAtDestination(currentCoords, state.activeTarget, thresholdMeters)) {
    return {
      nextState: {
        status: 'arrived',
        activeTarget: null,
        cancelledTarget: null,
        arrivedTargetName: state.activeTarget.name,
        mode: state.mode,
      },
      arrived: true,
      shouldClearRoute: true,
      shouldRedrawRoute: false,
      distanceMeters,
      message: ARRIVAL_MESSAGE,
    };
  }

  return {
    nextState: state,
    arrived: false,
    shouldClearRoute: false,
    shouldRedrawRoute: true,
    distanceMeters,
    message: null,
  };
}
