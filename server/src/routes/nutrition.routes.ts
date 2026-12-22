import { monthKey, monthlySlots, reserveMonth } from '../services/plate-spend';
import { dailyLimit, estimatePlate, photoInput, photoQuota, reserveAnalysis } from '../services/plate-analysis';
import { Router } from 'express';
import { z } from 'zod';
import { NutritionRecord } from '../models/nutrition-record.model';
import { rateLimit, ipKeyGenerator } from 'express-rate-limit';
import { findFoods } from '../services/food-catalog';
import { importRecipe } from '../services/recipe-import';
import { barcodeSchema, nutritionIdSchema, nutritionRecordsSchema } from '../validation/nutrition';
import { weightDateSchema } from '../validation/weight-entry';

const router = Router();
const catalogSearchLimit = rateLimit({
  windowMs: 60_000,
  limit: 10,
  keyGenerator: (req) => req.user!.uid ?? ipKeyGenerator(req.ip ?? ''),
});
const recipeImportLimit = rateLimit({
  windowMs: 60_000,
  limit: 5,
  keyGenerator: (req) => req.user!.uid ?? ipKeyGenerator(req.ip ?? ''),
});

router.get('/', async (req, res, next) => {
  try {
    const from = weightDateSchema.parse(req.query.from);
    const to = weightDateSchema.parse(req.query.to);
    const range = (Date.parse(to) - Date.parse(from)) / 86400000;
    if (range < 0 || range > 35) {
      res.status(400).json({ error: 'Choose a range of up to 36 days.' });
      return;
    }
    const rows = await NutritionRecord.find({
      userId: req.user!.uid,
      ...(req.query.scope === 'entries'
        ? { date: { $gte: from, $lte: to }, 'data.kind': 'entry' }
        : { $or: [{ date: null }, { date: { $gte: from, $lte: to } }] }),
    })
      .sort({ _id: 1 })
      .select('data -_id')
      .lean();
    res.json({ records: rows.map((row) => row.data), photoEnabled: dailyLimit() > 0 || undefined });
  } catch (error) {
    next(error);
  }
});

router.put('/', async (req, res, next) => {
  try {
    const records = nutritionRecordsSchema.parse(req.body);
    const userId = req.user!.uid;
    const writes = records.map((data) => ({
      updateOne: {
        filter: { userId, recordId: data.id },
        update: { $set: { data, date: 'date' in data ? data.date : null } },
        upsert: true,
      },
    }));
    await NutritionRecord.bulkWrite(writes);
    res.json({ records });
  } catch (error) {
    next(error);
  }
});

router.delete('/:id', async (req, res, next) => {
  try {
    await NutritionRecord.deleteOne({
      userId: req.user!.uid,
      recordId: nutritionIdSchema.parse(req.params.id),
    });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.get('/catalog/:code', async (req, res, next) => {
  try {
    res.json({ foods: await findFoods(barcodeSchema.parse(req.params.code), true) });
  } catch (error) {
    next(error);
  }
});

router.get('/catalog', catalogSearchLimit, async (req, res, next) => {
  try {
    const query = z.string().trim().min(2).max(80).parse(req.query.q);
    res.json({ foods: await findFoods(query, false) });
  } catch (error) {
    next(error);
  }
});

router.get('/plate', async (req, res, next) => {
  try {
    const limit = dailyLimit();
    res.set('Cache-Control', 'private, no-store');
    const slots = limit ? await monthlySlots() : 0;
    if (!slots) {
      res.json({remaining:0, correctionAvailable:false, monthlyBlocked: Boolean(limit)});
      return;
    }
    const quota = await photoQuota(limit, req.user!.uid);
    res.json({...quota, remaining:Math.min(slots, quota.remaining)});
  } catch (error) { next(error); }
});

router.post('/plate', rateLimit({
  windowMs: 60000, limit: 12, keyGenerator: req => req.user!.uid,
}), async (req, res, next) => {
  const limit = dailyLimit();
  if (!limit) { res.status(503).json({error:'Photo estimates are off.'}); return; }
  const input = photoInput.safeParse(req.body);
  if (!input.success) { res.status(400).json({error:'Invalid photo, weight or food correction.'}); return; }
  const now = new Date();
  const blocked = () => res.status(429).json({error:'Monthly photo budget reached.',monthlyBlocked:true});
  try {
    if (monthKey(now) !== monthKey(new Date(now.getTime()+60000)) || !await monthlySlots(now)) {
      blocked();
      return;
    }
    if (!await reserveAnalysis(limit, req.user!.uid, Boolean(input.data.correction))) {
      res.status(429).json({error:'Daily photo budget reached.'});
      return;
    }
    if (!await reserveMonth(now)) {
      blocked();
      return;
    }
  } catch (error) { next(error); return; }
  try {
    res.json(await estimatePlate(input.data, fetch, monthKey(now)));
  } catch {
    res.status(502).json({error:'Photo estimate unavailable.'});
  }
});

router.post('/recipe-import', recipeImportLimit, async (req, res, next) => {
  try {
    const url = z.string().url().max(2048).parse(req.body?.url);
    res.json(await importRecipe(url));
  } catch (error) {
    next(error);
  }
});

export default router;
