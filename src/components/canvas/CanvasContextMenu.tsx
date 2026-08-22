import { useEffect, useRef, useLayoutEffect, useState } from "react";
import { Copy, Download, ArrowUpToLine, ArrowDownToLine, Trash2 } from "lucide-react";

interface ContextMenuState {
  visible: boolean;
  x: number;
  y: number;
  itemId: string | null;
  itemType: string | null;
  hasImageUrl: boolean;
}

interface Props {
  menu: ContextMenuState;
  onClose: () => void;
  onDuplicate: (itemId: string) => void;
  onDownload: (itemId: string) => void;
  onBringToFront: (itemId: string) => void;
  onSendToBack: (itemId: string) => void;
  onDelete: (itemId: string) => void;
}

export function CanvasContextMenu({ menu, onClose, onDuplicate, onDownload, onBringToFront, onSendToBack, onDelete }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: menu.x, y: menu.y });

  useLayoutEffect(() => {
    if (!menu.visible || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const pad = 8;
    let x = menu.x;
    let y = menu.y;
    if (x + rect.width + pad > window.innerWidth) x = window.innerWidth - rect.width - pad;
    if (y + rect.height + pad > window.innerHeight) y = window.innerHeight - rect.height - pad;
    if (x < pad) x = pad;
    if (y < pad) y = pad;
    setPos({ x, y });
  }, [menu.visible, menu.x, menu.y]);

  useEffect(() => {
    if (!menu.visible) return;
    const handler = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent && e.key === "Escape") { onClose(); return; }
      if (e instanceof MouseEvent && ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    window.addEventListener("mousedown", handler);
    window.addEventListener("keydown", handler);
    return () => {
      window.removeEventListener("mousedown", handler);
      window.removeEventListener("keydown", handler);
    };
  }, [menu.visible, onClose]);

  if (!menu.visible || !menu.itemId) return null;

  const itemId = menu.itemId;

  const actions = [
    { label: "Duplicate", icon: Copy, action: () => onDuplicate(itemId) },
    ...(menu.hasImageUrl ? [{ label: "Download", icon: Download, action: () => onDownload(itemId) }] : []),
    { label: "Bring to Front", icon: ArrowUpToLine, action: () => onBringToFront(itemId) },
    { label: "Send to Back", icon: ArrowDownToLine, action: () => onSendToBack(itemId) },
    { label: "Delete", icon: Trash2, action: () => onDelete(itemId), destructive: true },
  ];

  return (
    <div
      ref={ref}
      className="fixed z-50 min-w-[180px] max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-border bg-popover p-1.5 shadow-xl animate-in fade-in-0 zoom-in-95"
      style={{ left: pos.x, top: pos.y }}
      role="menu"
    >
      {actions.map((a, i) => (
        <button
          key={i}
          role="menuitem"
          onClick={() => { a.action(); onClose(); }}
          className={`flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            (a as any).destructive ? "text-destructive hover:bg-destructive/10" : "text-popover-foreground hover:bg-accent"
          }`}
        >
          <a.icon className="h-4 w-4 shrink-0" />
          {a.label}
        </button>
      ))}
    </div>
  );
}
