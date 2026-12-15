import type { estates } from "@game/engine";
import {
  ArrowBigLeft,
  Bath,
  Coffee,
  Coins,
  Droplets,
  HandCoins,
  Landmark,
  Lock,
  Plane,
  Receipt,
  Siren,
  Sparkles,
  TrainFront,
  Zap,
} from "lucide-react";

/**
 * Icons for non-property tiles, from the bundled Lucide set (works offline). Maps can pick
 * variants by tile name (e.g. Pakistan's free-parking corner is a chai stall, Japan's an onsen).
 */
export function TileIcon({
  map,
  index,
  className,
}: {
  map: estates.MapDefinition;
  index: number;
  className: string;
}) {
  const t = map.tiles[index];
  const p = { className, "aria-hidden": true } as const;
  switch (t?.kind) {
    case "go":
      return <ArrowBigLeft {...p} />;
    case "jail":
      return <Lock {...p} />;
    case "goToJail":
      return <Siren {...p} />;
    case "freeParking":
      return /chai|dhaba/i.test(t.name) ? (
        <Coffee {...p} />
      ) : /onsen/i.test(t.name) ? (
        <Bath {...p} />
      ) : (
        <Landmark {...p} />
      );
    case "transit":
      return /airport/i.test(t.name) ? <Plane {...p} /> : <TrainFront {...p} />;
    case "utility":
      return /water/i.test(t.name) ? <Droplets {...p} /> : <Zap {...p} />;
    case "tax":
      return t.amount >= 120 ? <Receipt {...p} /> : <Coins {...p} />;
    case "card":
      return map.decks.findIndex((d) => d.id === t.deck) === 0 ? (
        <Sparkles {...p} />
      ) : (
        <HandCoins {...p} />
      );
    default:
      return null;
  }
}
