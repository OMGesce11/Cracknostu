import { BookOpenText, GitBranch, Mail, Play, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type Shortcut = {
  id: string;
  label: string;
  url: string;
  icon: LucideIcon;
  tint: string;
};

export const SHORTCUTS: Shortcut[] = [
  {
    id: "youtube",
    label: "YouTube",
    url: "https://www.youtube.com",
    icon: Play,
    tint: "#FF1F3D",
  },
  {
    id: "github",
    label: "GitHub",
    url: "https://github.com",
    icon: GitBranch,
    tint: "#0F172A",
  },
  {
    id: "x",
    label: "X",
    url: "https://x.com",
    icon: X,
    tint: "#1F2937",
  },
  {
    id: "wikipedia",
    label: "Wikipedia",
    url: "https://tr.wikipedia.org",
    icon: BookOpenText,
    tint: "#4B5563",
  },
  {
    id: "gmail",
    label: "Gmail",
    url: "https://mail.google.com",
    icon: Mail,
    tint: "#EA4335",
  },
];
