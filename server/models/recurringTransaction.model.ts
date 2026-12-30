import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from "mongoose";
import { softDeletePlugin, type SoftDeleteAttrs } from "./plugins/softDelete.plugin.js";

const recurringTransactionSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  name: { type: String, required: true, trim: true },
  categoryId: { type: Schema.Types.ObjectId, ref: "Category", required: true },
  accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
  amount: { type: Number, required: true, min: 0 },
  frequency: {
    type: String,
    enum: ['daily', 'weekly', 'biweekly', 'monthly', 'quarterly', 'yearly', 'custom'],
    required: true,
  },
  customInterval: {
    everyXDays: { type: Number, min: 1 },
    everyXWeeks: { type: Number, min: 1 },
    everyXMonths: { type: Number, min: 1 },
    dayOfMonth: { type: Number, min: 1, max: 31 },
    dayOfWeek: {
      type: String,
      enum: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    },
    weekOfMonth: {
      type: String,
      enum: ['First', 'Second', 'Third', 'Fourth', 'Last'],
    },
  },
  nextDueDate: { type: Date, required: true },
  // Day of month the schedule is anchored to, set by the service from
  // nextDueDate (never by the client). Month-based steps land on this day,
  // clamped to the month's length, so a rule on the 31st returns to the 31st
  // after February. Absent on rules created before it existed.
  anchorDay: { type: Number, min: 1, max: 31 },
  // endDate: { type: Date },
  // repeatCount: { type: Number, default: 0 },
  // maxRepeats: { type: Number },
  description: { type: String, trim: true },
  isActive: { type: Boolean, default: true },
  settled: { type: Boolean, default: false },
}, { timestamps: true });

export type RecurringTransactionAttrs = InferSchemaType<typeof recurringTransactionSchema> & SoftDeleteAttrs;
export type RecurringTransactionDocument = HydratedDocument<RecurringTransactionAttrs>;

// Mongoose 9: pre hooks get no `next` - throwing rejects the validation.
recurringTransactionSchema.pre('validate', function (this: RecurringTransactionDocument) {
  if (this.frequency === 'custom') {
    const c = this.customInterval ?? {};
    const count = [
      c.everyXDays ? 1 : 0,
      c.everyXWeeks ? 1 : 0,
      c.everyXMonths ? 1 : 0,
      c.dayOfMonth ? 1 : 0,
      (c.dayOfWeek && c.weekOfMonth) ? 1 : 0
    ].reduce((a, b) => a + b, 0);

    if (count === 0) throw new Error("Custom frequency requires at least one interval to be set.");
    if (count > 1) throw new Error("Custom frequency can only have one interval type set.");
    if ((c.dayOfWeek && !c.weekOfMonth) || (!c.dayOfWeek && c.weekOfMonth)) {
      throw new Error("Both dayOfWeek and weekOfMonth must be set together.");
    }
  }
});

recurringTransactionSchema.index({ isActive: 1, nextDueDate: 1 }); // the cron's "what's due" query

recurringTransactionSchema.plugin(softDeletePlugin);

const RecurringTransaction = mongoose.model<RecurringTransactionAttrs>("RecurringTransaction", recurringTransactionSchema);
export default RecurringTransaction;
