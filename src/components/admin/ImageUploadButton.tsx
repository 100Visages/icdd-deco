import React, { useRef } from 'react';
import { Loader2, Upload } from 'lucide-react';

interface ImageUploadButtonProps {
  onFileSelected: (file: File) => void;
  uploading?: boolean;
  disabled?: boolean;
  label?: string;
  accept?: string;
  className?: string;
}

/**
 * Reliable file picker trigger using an explicit button + ref click + sr-only input.
 * Avoids silent failures observed with <label><input className="hidden" /></label>
 * on iOS Safari, Android WebViews, and embedded iframes.
 */
export const ImageUploadButton: React.FC<ImageUploadButtonProps> = ({
  onFileSelected,
  uploading = false,
  disabled = false,
  label = 'Importer',
  accept = 'image/*',
  className = 'px-3.5 py-2 rounded-xl bg-[#005EA6] hover:bg-[#0074cc] border border-sky-400/40 text-xs font-bold text-white inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50',
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) {
            onFileSelected(file);
          }
          e.target.value = '';
        }}
      />
      <button
        type="button"
        disabled={uploading || disabled}
        onClick={() => {
          inputRef.current?.click();
        }}
        className={className}
      >
        {uploading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Upload className="w-3.5 h-3.5" />
        )}
        <span>{uploading ? 'Import…' : label}</span>
      </button>
    </>
  );
};
