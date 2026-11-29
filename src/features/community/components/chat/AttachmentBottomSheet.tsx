import React from 'react';
import { FileText, Camera, Image as ImageIcon, Headphones, Sparkles, BookOpen, X } from 'lucide-react';
import { NativeDialog } from '../../../../components/ui/NativeDialog';

interface AttachmentBottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onPickImage: () => void;
  onPickCamera?: () => void;
  onPickDocument: () => void;
  onComingSoon: (feature: string) => void;
}

export const AttachmentBottomSheet: React.FC<AttachmentBottomSheetProps> = ({
  isOpen,
  onClose,
  onPickImage,
  onPickCamera,
  onPickDocument,
  onComingSoon,
}) => {
  const items = [
    {
      id: 'document',
      label: 'Document / PDF',
      icon: <FileText size={26} className="text-white" />,
      bg: 'bg-indigo-600 shadow-indigo-500/25',
      action: () => {
        onClose();
        onPickDocument();
      },
    },
    {
      id: 'camera',
      label: 'Camera',
      icon: <Camera size={26} className="text-white" />,
      bg: 'bg-rose-500 shadow-rose-500/25',
      action: () => {
        onClose();
        if (onPickCamera) {
          onPickCamera();
        } else {
          onPickImage();
        }
      },
    },
    {
      id: 'gallery',
      label: 'Gallery Photos',
      icon: <ImageIcon size={26} className="text-white" />,
      bg: 'bg-purple-600 shadow-purple-500/25',
      action: () => {
        onClose();
        onPickImage();
      },
    },
    {
      id: 'audio',
      label: 'Audio File',
      icon: <Headphones size={26} className="text-white" />,
      bg: 'bg-amber-500 shadow-amber-500/25',
      action: () => {
        onClose();
        onPickDocument();
      },
    },
    {
      id: 'study-card',
      label: 'Quiz Question',
      icon: <Sparkles size={26} className="text-white" />,
      bg: 'bg-emerald-600 shadow-emerald-500/25',
      action: () => {
        onClose();
        onComingSoon('Sharing Quiz Questions in Chat');
      },
    },
    {
      id: 'study-note',
      label: 'Study Flashcard',
      icon: <BookOpen size={26} className="text-white" />,
      bg: 'bg-sky-500 shadow-sky-500/25',
      action: () => {
        onClose();
        onComingSoon('Sharing Flashcards in Chat');
      },
    },
  ];

  return (
    <NativeDialog
      isOpen={isOpen}
      onClose={onClose}
      variant="bottom-sheet"
      ariaLabel="Attach media or study item"
      dataTestId="attachment-bottom-sheet-dialog"
      className="max-w-md mx-auto"
      panelClassName="bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom,0px))] shadow-2xl border border-slate-200/80 dark:border-slate-800"
    >
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
          Share in Chat
        </span>
        <button
          type="button"
          onClick={onClose}
          className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-95 transition-all cursor-pointer"
          aria-label="Close attachment menu"
        >
          <X size={20} />
        </button>
      </div>

      <div className="grid grid-cols-3 gap-y-4 gap-x-4">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            data-testid={`attachment-item-${item.id}`}
            onClick={item.action}
            className="min-h-[44px] min-w-[44px] flex flex-col items-center gap-2 py-1 group active:scale-95 transition-transform cursor-pointer"
          >
            <div
              data-testid={`attachment-tile-box-${item.id}`}
              className={`w-14 h-14 rounded-2xl ${item.bg} flex items-center justify-center shadow-md group-hover:scale-105 transition-transform shrink-0`}
            >
              {item.icon}
            </div>
            <span className="text-[11.5px] font-semibold text-slate-700 dark:text-slate-200 text-center leading-tight">
              {item.label}
            </span>
          </button>
        ))}
      </div>
    </NativeDialog>
  );
};
