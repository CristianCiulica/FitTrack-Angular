import { routePreview } from '../utils/route-preview';
import { historyPage } from '../utils/history-page';
import { Router } from 'express';
import { Document } from 'mongoose';
import { RunningSession } from '../models/running-session.model';
import { sessionBodySchema } from '../validation/activity';
import { createOnce } from '../utils/idempotent-create';

const router = Router();

function serialize(doc: Document | any) {
  if (!doc) return doc;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    clientId: obj.clientId,
    userId: obj.userId,
    mode: obj.mode,
    startedAt: obj.startedAt,
    endedAt: obj.endedAt,
    durationSeconds: obj.durationSeconds,
    distanceMeters: obj.distanceMeters,
    kilometreTimes: obj.kilometreTimes,
    steps: obj.steps,
    averageSpeedKmh: obj.averageSpeedKmh,
    calories: obj.calories,
    route: obj.route ?? [],
  };
}

router.get('/', async (req, res, next) => {
  try {
    // Older installed clients still expect an unpaged response.
    if (req.query.limit !== undefined || req.query.cursor !== undefined) {
      const page = historyPage(req.query, 'startedAt');
      const items = await RunningSession.find({ userId: req.user!.uid, ...page.after })
        .select('-route').sort(page.sort).limit(page.limit + 1).lean();
      res.json({ sessions: items.slice(0, page.limit).map(row => ({ ...serialize(row), route: undefined, routeDeferred: row.routePointCount !== 0,
        routePreview: row.routePreview, routePointCount: row.routePointCount })), nextCursor: page.next(items) });
      return;
    }
    const items = await RunningSession.find({ userId: req.user!.uid }).sort({ startedAt: -1 }).lean();
    res.json({ sessions: items.map(serialize) });
  } catch (err) {
    next(err);
  }
});

router.get('/:id/route', async (req, res, next) => {
  try {
    const row = await RunningSession.findOne({ _id: req.params.id, userId: req.user!.uid })
      .select('route -_id').lean();
    if (!row) { res.status(404).json({ error: 'Run not found' }); return; }
    res.json({ route: row.route ?? [] });
  } catch (error) { next(error); }
});

router.post('/', async (req, res, next) => {
  try {
    const body = sessionBodySchema.parse(req.body);
    const data = { ...body, routePreview: routePreview(body.route), routePointCount: body.route?.length ?? 0 };
    const created = await createOnce(RunningSession, req.user!.uid, data);
    res.status(201).json({ session: serialize(created) });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const result = await RunningSession.deleteOne({ _id: req.params.id, userId: req.user!.uid });
    if (result.deletedCount === 0) {
      res.status(404).json({ error: 'Session not found' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    next(err);
  }
});

export default router;
