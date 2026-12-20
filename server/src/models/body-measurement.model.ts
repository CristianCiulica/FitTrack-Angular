import { Schema, model } from 'mongoose';
import { z } from 'zod';

const keys = [
  'neck', 'shoulders', 'chest', 'waist', 'hips',
  'leftArm', 'rightArm', 'leftForearm', 'rightForearm',
  'leftThigh', 'rightThigh', 'leftCalf', 'rightCalf',
] as const;
export const measurementInput = z.strictObject({
  cm: z.partialRecord(z.enum(keys), z.number().finite().min(1).max(400))
    .refine(values => Object.keys(values).length > 0),
  revision: z.number().int().min(0),
});

const schema = new Schema({
  userId: { type: String, required: true },
  date: { type: String, required: true },
  cm: { type: Map, of: Number, required: true },
  revision: { type: Number, required: true },
}, { timestamps: true });
schema.index({ userId: 1, date: 1 }, { unique: true });
export const BodyMeasurement = model('BodyMeasurement', schema);
