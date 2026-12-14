import { Shirt, Cpu, Sparkles, ShoppingBasket, Sofa, Dumbbell, Blocks, Gem, BookOpen, Wrench, Store } from "lucide-react";

const FLOOR_ICONS = {
  1: Shirt, 2: Cpu, 3: Sparkles, 4: ShoppingBasket,
  5: Sofa, 6: Dumbbell, 7: Blocks, 8: Gem, 9: BookOpen, 10: Wrench,
};

export default function FloorIcon({ floorNumber, size = 20 }) {
  const Icon = FLOOR_ICONS[floorNumber] || Store;
  return <Icon size={size} aria-hidden="true" />;
}
