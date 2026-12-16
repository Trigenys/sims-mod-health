import {
  Activity,
  AlertCircle,
  AlertTriangle,
  Archive,
  ArrowLeft,
  ArrowUpCircle,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode,
  Folder,
  FolderOpen,
  Globe,
  HardDrive,
  HeartPulse,
  HelpCircle,
  House,
  Info,
  Layers,
  Link2,
  MessageSquare,
  Package,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  X,
  XCircle,
  type LucideIcon
} from "lucide-react";

const iconMap: Record<string, LucideIcon> = {
  house: House,
  layers: Layers,
  "heart-pulse": HeartPulse,
  sparkles: Sparkles,
  settings: Settings,
  folder: Folder,
  "folder-open": FolderOpen,
  copy: Copy,
  search: Search,
  check: Check,
  "circle-check": CircleCheck,
  "arrow-up-circle": ArrowUpCircle,
  "alert-circle": AlertCircle,
  "help-circle": HelpCircle,
  "x-circle": XCircle,
  "message-square": MessageSquare,
  activity: Activity,
  "arrow-left": ArrowLeft,
  "arrow-up-down": ArrowUpDown,
  "chevron-down": ChevronDown,
  "chevron-left": ChevronLeft,
  "chevron-right": ChevronRight,
  download: Download,
  "external-link": ExternalLink,
  "file-code": FileCode,
  package: Package,
  "refresh-cw": RefreshCw,
  "rotate-ccw": RotateCcw,
  "shield-check": ShieldCheck,
  "alert-triangle": AlertTriangle,
  info: Info,
  x: X,
  link: Link2,
  sliders: SlidersHorizontal,
  archive: Archive,
  play: Play,
  pause: Pause,
  eye: Eye,
  "eye-off": EyeOff,
  globe: Globe,
  "hard-drive": HardDrive,
  wrench: Wrench
};

export function LineIcon({
  name,
  className,
  size = 18
}: {
  name: string;
  className?: string;
  size?: number;
}) {
  const Icon = iconMap[name] ?? Layers;
  return (
    <Icon
      className={className ?? "line-icon"}
      aria-hidden="true"
      focusable="false"
      size={size}
      strokeWidth={1.85}
    />
  );
}
