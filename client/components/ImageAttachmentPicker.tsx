import { useRef } from "react";
import { ImagePlus, X } from "lucide-react";

type ImageAttachmentPickerProps = {
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
};

export default function ImageAttachmentPicker({ files, onChange, disabled }: ImageAttachmentPickerProps) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="mt-6 border-t border-white/[0.07] pt-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[13px] font-semibold">Images</h3>
          <p className="mt-1 text-[10px] text-white/35">Attach challan or delivery photos. Any image up to 10 MB. Images upload when you save.</p>
        </div>
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          className="sr-only"
          onChange={(event) => {
            onChange([...files, ...Array.from(event.target.files ?? [])]);
            event.target.value = "";
          }}
        />
        <button type="button" disabled={disabled} onClick={() => input.current?.click()} className="flex h-10 items-center gap-2 rounded-xl border border-[#2563EB]/30 px-4 text-[11px] font-semibold text-[#2563EB] transition hover:bg-[#2563EB]/[0.06] disabled:cursor-not-allowed disabled:opacity-50">
          <ImagePlus size={14} /> Add images
        </button>
      </div>
      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5">
              <span className="truncate text-[11px] text-white/70" title={file.name}>{file.name}</span>
              <button type="button" aria-label={`Remove ${file.name}`} disabled={disabled} onClick={() => onChange(files.filter((_, itemIndex) => itemIndex !== index))} className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white/40 transition hover:bg-white/[0.05] hover:text-[#f0a297] disabled:opacity-50">
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
