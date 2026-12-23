import { Code2, FileText, Image as ImageIcon, Link2 } from 'lucide-react';
import { ClipItem } from '../types/clip';

interface ClipTypeIconProps {
  item: ClipItem;
  selected?: boolean;
}

export function ClipTypeIcon({ item, selected }: ClipTypeIconProps) {
  if (item.type === 'color' && item.colorHex) {
    return (
      <span
        aria-hidden="true"
        className="h-4 w-4 shrink-0 rounded-[4px] border border-black/15 dark:border-white/20"
        style={{ backgroundColor: item.colorHex }}
      />
    );
  }

  const iconClass = selected
    ? 'h-4 w-4 shrink-0 text-blue-600 dark:text-blue-300'
    : 'h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500';

  switch (item.type) {
    case 'link':
      return <Link2 className={iconClass} />;
    case 'image':
      return <ImageIcon className={iconClass} />;
    case 'code':
      return <Code2 className={iconClass} />;
    case 'text':
    default:
      return <FileText className={iconClass} />;
  }
}
