import { Injectable } from '@angular/core';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { RunningSession } from '../models/running-session.model';

export interface NativeRunSnapshot {
  active: boolean;
  routeVersion?: string;
  routeOffset?: number;
  session?: Omit<RunningSession, 'id'> & { gpsAccuracy?: number; trackingError?: string };
}
interface RouteCursor {
  version: string;
  points: [number, number][];
}

// Every native start and route compaction produces a new version. A missing
// version denotes a complete snapshot, also compatible with older plugins.
export function mergeNativeRoute(
  owner: string,
  snapshot: NativeRunSnapshot,
  cursor?: RouteCursor,
): NativeRunSnapshot {
  if (!snapshot.routeOffset) return snapshot;
  const session = snapshot.session;
  if (
    !cursor ||
    !cursor.version ||
    snapshot.routeVersion !== cursor.version ||
    session?.userId !== owner ||
    cursor.points.length !== snapshot.routeOffset ||
    !Array.isArray(session.route)
  ) {
    throw new Error('Invalid run checkpoint. A full snapshot is required.');
  }
  const route = session.route.length ? cursor.points.concat(session.route) : cursor.points;
  return { active: snapshot.active, routeVersion: cursor.version, session: { ...session, route } };
}

interface RunPlugin {
  start(options: { session: Omit<RunningSession, 'id'> }): Promise<void>;
  snapshot(options: {
    owner: string;
    routeVersion?: string;
    routeOffset?: number;
  }): Promise<NativeRunSnapshot>;
  stop(options: { owner: string }): Promise<NativeRunSnapshot>;
  clear(options: { owner: string }): Promise<void>;
}
const plugin = registerPlugin<RunPlugin>('FitTrackRun');

@Injectable({ providedIn: 'root' })
export class NativeRunService {
  readonly available =
    Capacitor.getPlatform() === 'android' ||
    (Capacitor.getPlatform() === 'ios' && Capacitor.isPluginAvailable('FitTrackRun'));
  start(session: Omit<RunningSession, 'id'>) {
    return plugin.start({ session });
  }
  async snapshot(owner: string, cursor?: RouteCursor) {
    const snapshot = await plugin.snapshot(
      cursor
        ? {
            owner,
            routeVersion: cursor.version,
            routeOffset: cursor.points.length,
          }
        : { owner },
    );
    return mergeNativeRoute(owner, snapshot, cursor);
  }
  stop(owner: string) {
    return plugin.stop({ owner });
  }
  clear(owner: string) {
    return this.available ? plugin.clear({ owner }) : Promise.resolve();
  }
}
