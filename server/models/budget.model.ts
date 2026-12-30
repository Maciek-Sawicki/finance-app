import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from "mongoose";
import { softDeletePlugin, type SoftDeleteAttrs } from "./plugins/softDelete.plugin.js";

const budgetSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  categoryId: { type: Schema.Types.ObjectId, ref: "Category", required: true },

  // The configured limit. The effective limit for this period is
  // amount + carriedOver (see budget.service.ts).
  amount: { type: Number, required: true, min: 0 },
  currency: { type: String, required: true },

  // Calendar days at UTC midnight, both inclusive.
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },

  // "fixed": one period, startDate..endDate as given.
  // "recurring": one document per period. endDate is derived from startDate
  // and recurrencePeriod, and when a period ends the rollover job creates the
  // next one (rolledOver marks that it has).
  type: { type: String, enum: ["fixed", "recurring"], default: "fixed" },
  recurrencePeriod: {
    type: String,
    enum: ["weekly", "monthly", "quarterly", "yearly"],
  },
  // Day of month month-based periods are anchored to (see recurringSchedule.ts
  // for the same idea), so a series started on the 31st doesn't drift.
  anchorDay: { type: Number, min: 1, max: 31 },
  rolledOver: { type: Boolean, default: false },

  // Recurring only: unspent money from the previous period is added to the
  // next one's limit, recorded here in the budget's currency.
  carryOver: { type: Boolean, default: false },
  carriedOver: { type: Number, default: 0, min: 0 },
}, { timestamps: true });

budgetSchema.index({ type: 1, rolledOver: 1, endDate: 1 }); // the rollover job's query

budgetSchema.plugin(softDeletePlugin);

export type BudgetAttrs = InferSchemaType<typeof budgetSchema> & SoftDeleteAttrs;
export type BudgetDocument = HydratedDocument<BudgetAttrs>;

export default mongoose.model<BudgetAttrs>("Budget", budgetSchema);
