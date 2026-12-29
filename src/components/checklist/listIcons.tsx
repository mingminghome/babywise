import {
  Baby,
  Backpack,
  CheckSquare,
  Gift,
  Heart,
  Home,
  Package,
  Plane,
  ShoppingCart,
} from 'lucide-react';
import type { ChecklistIconKey } from '../../core/checklist/types';

export function ListIcon({
  icon,
  size = 16,
}: {
  icon: ChecklistIconKey;
  size?: number;
}) {
  switch (icon) {
    case 'package':
      return <Package size={size} />;
    case 'shopping-cart':
      return <ShoppingCart size={size} />;
    case 'backpack':
      return <Backpack size={size} />;
    case 'plane':
      return <Plane size={size} />;
    case 'home':
      return <Home size={size} />;
    case 'baby':
      return <Baby size={size} />;
    case 'gift':
      return <Gift size={size} />;
    case 'heart':
      return <Heart size={size} />;
    case 'check-square':
    default:
      return <CheckSquare size={size} />;
  }
}
