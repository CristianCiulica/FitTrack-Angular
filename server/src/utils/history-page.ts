import { z } from 'zod';

const options = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.string().max(512).optional(),
});
const position = z.tuple([z.string().min(1).max(128), z.string().regex(/^[a-f0-9]{24}$/)]);

// The object id breaks ties when multiple activities have the same timestamp.
export function historyPage(query: unknown, field: 'date' | 'startedAt') {
  const { limit, cursor } = options.parse(query);
  let after = {};
  if (cursor !== undefined) {
    let decoded: unknown;
    try {
      decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString());
    } catch {
      decoded = null;
    }
    const [date, id] = position.parse(decoded);
    after = { $or: [{ [field]: { $lt: date } }, { [field]: date, _id: { $lt: id } }] };
  }
  return {
    limit,
    after,
    sort: { [field]: -1, _id: -1 } as const,
    next(rows: Record<string, unknown>[]) {
      if (rows.length <= limit) return null;
      const last = rows[limit - 1];
      return Buffer.from(JSON.stringify([last[field], String(last._id)])).toString('base64url');
    },
  };
}
