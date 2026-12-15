import { z } from "zod";
import type { EstatesAction } from "./actions";

const tile = z.number().int().nonnegative();
const cardRef = z.strictObject({ deck: z.string().min(1), card: z.string().min(1) });
const bundle = z.strictObject({
  cash: z.number().int().nonnegative(),
  tiles: z.array(tile),
  jailCards: z.array(cardRef),
});
const t = <T extends string>(type: T) => z.literal(type);

/** Runtime validation for actions arriving from untrusted clients. */
export const actionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: t("roll") }),
  z.strictObject({ type: t("endTurn") }),
  z.strictObject({ type: t("payJailFine") }),
  z.strictObject({ type: t("useJailCard"), deck: z.string().min(1) }),
  z.strictObject({ type: t("buy") }),
  z.strictObject({ type: t("decline") }),
  z.strictObject({ type: t("bid"), amount: z.number().int().positive() }),
  z.strictObject({ type: t("passBid") }),
  z.strictObject({ type: t("chooseShortcut"), steps: z.number().int().positive() }),
  z.strictObject({ type: t("chooseDestination"), tile }),
  z.strictObject({ type: t("build"), tile }),
  z.strictObject({ type: t("sellBuilding"), tile }),
  z.strictObject({ type: t("mortgage"), tile }),
  z.strictObject({ type: t("unmortgage"), tile }),
  z.strictObject({
    type: t("proposeTrade"),
    to: z.string().min(1),
    give: bundle,
    receive: bundle,
  }),
  z.strictObject({
    type: t("counterTrade"),
    tradeId: z.number().int(),
    give: bundle,
    receive: bundle,
  }),
  z.strictObject({ type: t("acceptTrade"), tradeId: z.number().int() }),
  z.strictObject({ type: t("rejectTrade"), tradeId: z.number().int() }),
  z.strictObject({ type: t("cancelTrade"), tradeId: z.number().int() }),
  z.strictObject({ type: t("payDebt") }),
  z.strictObject({ type: t("declareBankruptcy") }),
  z.strictObject({ type: t("resign") }),
  z.strictObject({ type: t("timeout"), reply: z.string().min(1).optional() }),
  z.strictObject({ type: t("endByTimeLimit") }),
]) satisfies z.ZodType<EstatesAction>;
