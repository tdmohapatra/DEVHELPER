import { Mail, Github, Linkedin, ExternalLink, ShieldCheck, Cpu, Code2, Award, Copy, Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/components/ui/toast";
import { isTauri } from "@/lib/platform";

export interface AboutModalProps {
  open: boolean;
  onClose: () => void;
}

export function AboutModal({ open, onClose }: AboutModalProps) {
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const developerInfo = {
    name: "TARAKANTA DASMOHAPATRA",
    title: "Principal Software Architect & Full-Stack Systems Engineer",
    email: "tmohapatra111@gmail.com",
    github: "https://github.com/tdmohapatra",
    githubUser: "tdmohapatra",
    linkedin: "https://www.linkedin.com/in/tarakanta-dasmohapatra",
    linkedinUser: "tarakanta-dasmohapatra",
  };

  const handleCopyEmail = () => {
    navigator.clipboard.writeText(developerInfo.email);
    setCopied(true);
    toast.success("Email copied to clipboard: " + developerInfo.email);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleOpenLink = (url: string) => {
    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in">
      <div className="relative w-full max-w-xl rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-5">
        {/* Header / Brand */}
        <div className="flex items-start justify-between border-b border-border/70 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-primary/60 text-primary-foreground font-bold shadow-md">
              <Code2 className="size-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold tracking-tight text-foreground">TDM-DEV-HELPER</h2>
                <Badge variant="default" className="text-[10px] uppercase font-bold tracking-wider">
                  v0.1.0
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                AI-Powered Full-Stack Developer Engineering Workstation
              </p>
            </div>
          </div>
          <Badge variant={isTauri() ? "success" : "secondary"} className="text-[10px]">
            {isTauri() ? "Windows Desktop App" : "Webview Sandbox"}
          </Badge>
        </div>

        {/* Creator & Architect Card */}
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary uppercase tracking-wider">
            <Award className="size-4 text-primary" /> Creator &amp; Lead Architect
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-foreground tracking-tight">
                {developerInfo.name}
              </h3>
              <p className="text-xs text-muted-foreground">
                {developerInfo.title}
              </p>
            </div>
          </div>

          {/* Contact & Social Links */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-xs">
            {/* Email */}
            <div className="flex items-center justify-between gap-1.5 rounded-lg border border-border/80 bg-background/80 px-2.5 py-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                <Mail className="size-3.5 text-rose-500 shrink-0" />
                <span className="truncate text-[11px] font-mono">{developerInfo.email}</span>
              </div>
              <button
                type="button"
                onClick={handleCopyEmail}
                className="text-muted-foreground hover:text-foreground shrink-0 p-0.5"
                title="Copy email"
              >
                {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
              </button>
            </div>

            {/* GitHub */}
            <button
              type="button"
              onClick={() => handleOpenLink(developerInfo.github)}
              className="flex items-center justify-between gap-1.5 rounded-lg border border-border/80 bg-background/80 px-2.5 py-1.5 hover:border-primary/50 hover:bg-secondary/60 transition-colors text-left"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Github className="size-3.5 text-foreground shrink-0" />
                <span className="truncate text-[11px] font-medium">{developerInfo.githubUser}</span>
              </div>
              <ExternalLink className="size-3 text-muted-foreground shrink-0" />
            </button>

            {/* LinkedIn */}
            <button
              type="button"
              onClick={() => handleOpenLink(developerInfo.linkedin)}
              className="flex items-center justify-between gap-1.5 rounded-lg border border-border/80 bg-background/80 px-2.5 py-1.5 hover:border-primary/50 hover:bg-secondary/60 transition-colors text-left"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Linkedin className="size-3.5 text-sky-500 shrink-0" />
                <span className="truncate text-[11px] font-medium">LinkedIn</span>
              </div>
              <ExternalLink className="size-3 text-muted-foreground shrink-0" />
            </button>
          </div>
        </div>

        {/* Platform Architecture Highlights */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg border border-border/60 bg-muted/30 p-2.5 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Cpu className="size-3.5 text-emerald-500" /> Desktop Native Core
            </div>
            <p className="text-[11px] text-muted-foreground">
              Rust Tauri 2.0 with Windows SChannel native-TLS, tokio-postgres, rusqlite, and tiberius SSPI.
            </p>
          </div>

          <div className="rounded-lg border border-border/60 bg-muted/30 p-2.5 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <ShieldCheck className="size-3.5 text-amber-500" /> Security &amp; Privacy
            </div>
            <p className="text-[11px] text-muted-foreground">
              Windows DPAPI encrypted vault, 100% offline local-first storage, zero-raw-PHI guardrails.
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between border-t border-border/70 pt-4 text-xs">
          <span className="text-[11px] text-muted-foreground">
            Built with Rust, React 19, TypeScript, TailwindCSS &amp; Monaco
          </span>
          <Button size="sm" onClick={onClose} className="px-5">
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
