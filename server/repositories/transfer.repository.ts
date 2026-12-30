import mongoose from "mongoose";
import Transfer, { type TransferAttrs } from "../models/transfer.model.js";
import { softDeleteUpdate } from "../models/plugins/softDelete.plugin.js";
import type { Id, SessionOption } from "../types/common.js";

export const create = async (data: mongoose.AnyKeys<TransferAttrs>, { session }: SessionOption = {}) => {
  const [doc] = await Transfer.create([data], { session, ordered: true });
  return doc;
};

export const deleteById = (userId: Id, transferId: Id, { session }: SessionOption = {}) =>
  Transfer.findOneAndUpdate({ _id: transferId, userId }, softDeleteUpdate(), { returnDocument: "after", session });
