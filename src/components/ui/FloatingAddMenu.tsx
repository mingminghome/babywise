import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';

export type FloatingAddAction = {
  id: string;
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  /** Highlight as the primary / most frequent action (placed closest to thumb). */
  primary?: boolean;
};

type Props = {
  ariaLabel: string;
  /** Spoken label for the open trigger (defaults to ariaLabel). */
  closeLabel?: string;
  actions: readonly FloatingAddAction[];
  /** Lift above a floating Undo snackbar when active. */
  hasBottomOffset?: boolean;
  /** Hide when a bulk bar or conflicting overlay is open. */
  hidden?: boolean;
  onOpenChange?: (open: boolean) => void;
};

/**
 * Reusable Speed-Dial Floating Action Button (`+`) shared across tabs.
 * - 1 action: triggers immediately on tap.
 * - 2+ actions: fans out labeled pills; `primary` sits closest to `+`.
 */
export function FloatingAddMenu({
  ariaLabel,
  closeLabel,
  actions,
  hasBottomOffset = false,
  hidden = false,
  onOpenChange,
}: Props) {
  const [open, setOpen] = useState(false);

  const ordered = useMemo(() => {
    const list = [...actions];
    list.sort((a, b) => Number(Boolean(b.primary)) - Number(Boolean(a.primary)));
    return list;
  }, [actions]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  useEffect(() => {
    if (hidden && open) setOpen(false);
  }, [hidden, open]);

  useEffect(() => {
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  if (hidden || ordered.length === 0) return null;

  const isSingle = ordered.length === 1;
  const triggerLabel = open && closeLabel ? closeLabel : ariaLabel;

  return (
    <>
      {open && !isSingle && (
        <div
          className="fab-menu-scrim"
          aria-hidden="true"
          onClick={() => setOpen(false)}
        />
      )}

      <div
        className={`fab-menu-anchor ${hasBottomOffset ? 'has-undo' : ''} ${
          open ? 'is-open' : ''
        }`}
      >
        {open && !isSingle && (
          <div className="fab-menu-list" role="menu" aria-label={ariaLabel}>
            {ordered.map((act) => (
              <button
                key={act.id}
                type="button"
                role="menuitem"
                className={`fab-menu-pill ${act.primary ? 'is-primary' : ''}`}
                onClick={() => {
                  setOpen(false);
                  act.onSelect();
                }}
              >
                <span className="fab-menu-pill-label">{act.label}</span>
                <span className="fab-menu-pill-icon" aria-hidden="true">
                  {act.icon}
                </span>
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          className={`fab fab-menu-trigger ${open ? 'is-open' : ''}`}
          aria-label={triggerLabel}
          title={triggerLabel}
          aria-haspopup={isSingle ? undefined : 'menu'}
          aria-expanded={isSingle ? undefined : open}
          onClick={() => {
            if (isSingle) {
              ordered[0]?.onSelect();
            } else {
              setOpen((v) => !v);
            }
          }}
        >
          <Plus size={28} aria-hidden="true" />
        </button>
      </div>
    </>
  );
}
