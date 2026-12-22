import { Schema, model } from 'mongoose';

// Integer micro-USD. GPT-6 Luna standard: <= 4,000 input tokens at $0.125/M
// (including cache writes) and <= 1,000 output at $0.50/M = $0.001.
// Reserve another 50% per attempt; leave $0.50 of the $2 ceiling unallocated.
export const maxPlateInput = 4000;
export const maxPlateOutput = 1000;
const perAttempt = 1500;
const monthly = 1_500_000;
const ledger = model(
  'PlateMonthlySpend',
  new Schema({
    _id: { type: String, required: true },
    reserved: { type: Number, required: true },
  }),
);

export function monthKey(now = new Date()) {
  return now.toISOString().slice(0, 7);
}

// No complete usage history before launch. Only allow the partial month
// if an operator has verified its opening spend, rounded UP to cents.
export function capacity(key: string, opening = process.env.PLATE_2026_12_OPENING_CENTS) {
  if (key < '2026-12') return 0;
  if (key !== '2026-12') return monthly;
  if (!opening || !/^\d{1,3}$/.test(opening)) return 0;
  return Math.max(0, monthly - Number(opening) * 10000);
}

export async function monthlySlots(now = new Date()) {
  const key = monthKey(now);
  const ceiling = capacity(key);
  if (!ceiling) return 0;
  const row = await ledger.findById(key).lean();
  return Math.max(0, Math.floor((ceiling - (row?.reserved ?? 0)) / perAttempt));
}

// Never refund timeouts or failed calls: the provider may already have billed them.
export async function reserveMonth(now = new Date()) {
  const key = monthKey(now);
  const ceiling = capacity(key);
  if (ceiling < perAttempt) return false;
  try {
    await ledger.findOneAndUpdate(
      { _id: key, reserved: { $lte: ceiling - perAttempt } },
      { $inc: { reserved: perAttempt } },
      { upsert: true, writeConcern: { w: 'majority' } },
    );
    return true;
  } catch (e) {
    if ((e as { code?: number })?.code === 11000) return false;
    throw e;
  }
}
