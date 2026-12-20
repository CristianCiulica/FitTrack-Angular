import { Router } from 'express';
import { z } from 'zod';
import { BodyMeasurement, measurementInput } from '../models/body-measurement.model';
import { weightDateSchema } from '../validation/weight-entry';

const router = Router();
const conflict = { error: 'This log changed on another device. Reload before editing.' };
const fields = 'date cm revision -_id';

router.get('/', async (req, res, next) => {
  try {
    const entries = await BodyMeasurement.find({userId: req.user!.uid})
      .sort({date: -1}).select(fields).lean();
    res.json({entries});
  } catch (error) { next(error); }
});

router.put('/:date', async (req, res, next) => {
  try {
    const date = weightDateSchema.parse(req.params.date);
    const {cm, revision} = measurementInput.parse(req.body);
    const entry = await BodyMeasurement.findOneAndUpdate(
      { userId: req.user!.uid, date, revision },
      { $set: {cm}, $inc: { revision: 1 } },
      { returnDocument: 'after', upsert: revision === 0, runValidators: true },
    ).select(fields).lean();
    if (!entry) { res.status(409).json(conflict); return; }
    res.json({entry});
  } catch (error) {
    if ((error as {code?:number})?.code === 11000) { res.status(409).json(conflict); return; }
    next(error);
  }
});

router.delete('/:date/:revision', async (req, res, next) => {
  try {
    const date = weightDateSchema.parse(req.params.date);
    const revision = z.coerce.number().int().positive().parse(req.params.revision);
    const result = await BodyMeasurement.deleteOne({ userId: req.user!.uid, date, revision });
    if (!result.deletedCount) { res.status(409).json(conflict); return; }
    res.status(204).end();
  } catch (error) { next(error); }
});

export default router;
