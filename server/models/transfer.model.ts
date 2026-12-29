import mongoose, { Schema, type InferSchemaType, type HydratedDocument } from "mongoose";
import { softDeletePlugin, type SoftDeleteAttrs } from "./plugins/softDelete.plugin.js";

const transferSchema = new Schema({
  userId: {
    type: Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  fromAccountId: {
    type: Schema.Types.ObjectId,
    ref: "Account",
    required: true,
  },
  toAccountId: {
    type: Schema.Types.ObjectId,
    ref: "Account",
    required: true,
  },
  fromAmount: {
    type: Number,
    required: true,
    min: 0,
  },
  toAmount: {
    type: Number,
    required: true,
    min: 0,
  },
  exchangeRate: {
    type: Number,
    required: true,
    min: 0,
  },
}, {
  timestamps: true,
});

transferSchema.plugin(softDeletePlugin);

export type TransferAttrs = InferSchemaType<typeof transferSchema> & SoftDeleteAttrs;
export type TransferDocument = HydratedDocument<TransferAttrs>;

const Transfer = mongoose.model<TransferAttrs>("Transfer", transferSchema);
export default Transfer;
