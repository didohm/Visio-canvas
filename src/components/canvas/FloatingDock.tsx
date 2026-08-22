import { memo } from "react";
import { MousePointer2, ImagePlus, Trash2, Type, Download, Wand2 } from "lucide-react";
import { motion } from "framer-motion";
import { ShortcutsButton } from "./ShortcutsPanel";

interface Props {
  tool: "select" | "upload" | "text";
  onToolChange: (tool: "select" | "upload" | "text") => void;
  onUpload: () => void;
  selectedId: string | null;
  selectedType: string | null;
  onDelete: () => void;
  onDownload: () => void;
  onAiGenerate?: () => void;
}

export const FloatingDock = memo(function FloatingDock({ tool, onToolChange, onUpload, selectedId, selectedType, onDelete, onDownload, onAiGenerate }: Props) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, delay: 0.2 }}
      className="absolute bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 z-20 flex max-w-[calc(100vw-0.75rem)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-2xl border border-border bg-card/95 px-2 py-2 shadow-xl backdrop-blur-xl [scrollbar-width:none] sm:bottom-6 sm:max-w-none sm:overflow-visible"
      style={{ scrollbarWidth: "none" }}
    >
      <DockButton icon={<MousePointer2 className="h-4 w-4" />} label="Select" active={tool === "select"} onClick={() => onToolChange("select")} ariaPressed={tool === "select"} />
      <DockButton icon={<Type className="h-4 w-4" />} label="Text" active={tool === "text"} onClick={() => onToolChange("text")} ariaPressed={tool === "text"} />
      <DockButton icon={<ImagePlus className="h-4 w-4" />} label="Upload" active={false} onClick={onUpload} />

      <div className="mx-1 h-6 w-px shrink-0 bg-border" aria-hidden />
      <span data-ai-generate-trigger>
        <DockButton icon={<Wand2 className="h-4 w-4" />} label="AI Generate Image" active={false} onClick={() => onAiGenerate?.()} />
      </span>
      <ShortcutsButton />

      {selectedId && (
        <>
          <div className="mx-1 h-6 w-px shrink-0 bg-border" aria-hidden />
          {selectedType === "image" && (
            <DockButton icon={<Download className="h-4 w-4" />} label="Download" active={false} onClick={onDownload} />
          )}
          <DockButton icon={<Trash2 className="h-4 w-4" />} label="Delete" active={false} onClick={onDelete} destructive />
        </>
      )}
    </motion.div>
  );
});

const DockButton = memo(function DockButton({
  icon,
  label,
  active,
  onClick,
  destructive,
  ariaPressed,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  destructive?: boolean;
  ariaPressed?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={ariaPressed}
      className={`flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:h-9 sm:w-9 ${
        active
          ? "bg-primary text-primary-foreground shadow-sm"
          : destructive
            ? "text-destructive hover:bg-destructive/10"
            : "text-muted-foreground hover:bg-muted hover:text-foreground"
      }`}
    >
      {icon}
    </button>
  );
});
