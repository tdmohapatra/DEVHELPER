import { useCallback, useEffect, useMemo, useState } from "react";
import { Mail, Play, Square, Trash2, RefreshCw, Send, KeyRound, Code2 } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { NativeNotice } from "@/components/NativeNotice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { toast } from "@/components/ui/toast";
import { cn, copyToClipboard } from "@/lib/utils";
import { invokeNative, isTauri } from "@/lib/platform";
import { usePlatformStore } from "@/stores/usePlatformStore";

interface CapturedEmail {
  id: string;
  receivedAt: number;
  from: string;
  to: string[];
  subject: string;
  dateHdr: string;
  textBody: string;
  htmlBody: string;
  rawSource: string;
  extractedOtps: string[];
}

interface SmtpStatus {
  running: boolean;
  port: number | null;
  emailCount: number;
}

export function SmtpCatcherTool() {
  const { setToolSnapshot } = usePlatformStore();

  const [port, setPort] = useState("1025");
  const [status, setStatus] = useState<SmtpStatus>({ running: false, port: null, emailCount: 0 });
  const [emails, setEmails] = useState<CapturedEmail[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"html" | "text" | "raw">("html");
  const [search, setSearch] = useState("");

  const refresh = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [st, list] = await Promise.all([
        invokeNative<SmtpStatus>("smtp_catcher_status"),
        invokeNative<CapturedEmail[]>("list_captured_emails"),
      ]);
      setStatus(st);
      setEmails(list);
    } catch {
      // ignore poll error
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 2500);
    return () => clearInterval(timer);
  }, [refresh]);

  const toggle = async () => {
    if (!isTauri()) return;
    try {
      if (status.running) {
        const st = await invokeNative<SmtpStatus>("stop_smtp_catcher");
        setStatus(st);
        toast.info("SMTP Catcher stopped");
      } else {
        const st = await invokeNative<SmtpStatus>("start_smtp_catcher", { port: Number(port) || 1025 });
        setStatus(st);
        toast.success(`Local SMTP Catcher listening on 127.0.0.1:${st.port}`);
      }
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const sendTest = async () => {
    const targetPort = status.port ?? (Number(port) || 1025);
    try {
      await invokeNative("send_test_smtp_email", { port: targetPort });
      toast.success("Sent test OTP verification email to DevHelper Inbox");
      await refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return emails;
    return emails.filter((e) => `${e.subject} ${e.from} ${e.to.join(",")} ${e.textBody}`.toLowerCase().includes(q));
  }, [emails, search]);

  const selected = useMemo(
    () => emails.find((e) => e.id === selectedId) ?? filtered[0] ?? null,
    [emails, filtered, selectedId],
  );

  useEffect(() => {
    if (selected) {
      setToolSnapshot("smtp-catcher", {
        summary: `SMTP Inbox (${emails.length}) — "${selected.subject}" from ${selected.from}`,
        payload: `${selected.subject}\nOTPs: ${selected.extractedOtps.join(", ")}\n\n${selected.textBody.slice(0, 2000)}`,
      });
    }
  }, [selected, emails.length, setToolSnapshot]);

  return (
    <ToolShell
      toolId="smtp-catcher"
      title="Local SMTP Email Catcher"
      description="Embedded Mailpit/MailHog-style SMTP inbox (:1025). Capture transactional emails & OTP codes locally without external mail servers."
      requiresNative
      fullBleed
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant={status.running ? "success" : "outline"}>
            {status.running ? `SMTP :${status.port}` : "Stopped"}
          </Badge>
          <Button size="sm" variant={status.running ? "destructive" : "default"} onClick={() => void toggle()} disabled={!isTauri()}>
            {status.running ? <Square className="size-3.5" /> : <Play className="size-3.5" />}
            {status.running ? "Stop SMTP" : "Start SMTP"}
          </Button>
          <Button size="sm" variant="outline" disabled={!status.running} onClick={() => void sendTest()}>
            <Send className="size-3.5" /> Test Email
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={emails.length === 0}
            onClick={async () => {
              await invokeNative("clear_captured_emails");
              setSelectedId(null);
              await refresh();
            }}
          >
            <Trash2 className="size-3.5" /> Clear
          </Button>
        </div>
      }
    >
      <div className="flex h-full min-h-0 flex-col">
        {!isTauri() && (
          <div className="p-3 pb-0">
            <NativeNotice what="Local SMTP listener (:1025)" />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-card/40 px-3 py-2 text-xs">
          <span className="text-muted-foreground">SMTP Port:</span>
          <Input value={port} onChange={(e) => setPort(e.target.value)} disabled={status.running} className="h-7 w-20 font-mono text-xs" />
          <code className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] text-emerald-400">
            SMTP_HOST=127.0.0.1  SMTP_PORT={status.port ?? (port || "1025")}
          </code>
          <CopyButton value={`SMTP_HOST=127.0.0.1\nSMTP_PORT=${status.port ?? (port || "1025")}`} size="sm" variant="ghost" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search subject, recipient, OTP…" className="ml-auto h-7 w-64 text-xs" />
          <Button size="icon" variant="ghost" className="size-7" onClick={() => void refresh()}>
            <RefreshCw className="size-3.5" />
          </Button>
        </div>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[360px_1fr]">
          <div className="min-h-0 overflow-y-auto border-r border-border divide-y divide-border/50">
            {filtered.map((mail) => {
              const active = selected?.id === mail.id;
              return (
                <button
                  key={mail.id}
                  type="button"
                  onClick={() => setSelectedId(mail.id)}
                  className={cn(
                    "flex w-full flex-col gap-1 px-3 py-2.5 text-left text-xs transition-colors",
                    active ? "bg-primary/15" : "hover:bg-secondary/50",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-semibold">{mail.subject}</span>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {new Date(mail.receivedAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <div className="truncate font-mono text-[11px] text-muted-foreground">
                    {mail.from} → {mail.to.join(", ") || "—"}
                  </div>
                  {mail.extractedOtps.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {mail.extractedOtps.map((otp) => (
                        <Badge key={otp} variant="success" className="font-mono text-[10px]">
                          OTP: {otp}
                        </Badge>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
            {filtered.length === 0 && (
              <div className="py-16 text-center text-xs text-muted-foreground space-y-2">
                <Mail className="mx-auto size-8 opacity-35" />
                <p>Start the SMTP Catcher and point your app to <code>127.0.0.1:{port}</code>, or click <strong>Test Email</strong>.</p>
              </div>
            )}
          </div>

          <div className="flex min-h-0 flex-col bg-zinc-950/70">
            {selected ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-card/50 px-3 py-2 text-xs">
                  <div className="min-w-0 space-y-0.5">
                    <div className="truncate font-semibold text-sm">{selected.subject}</div>
                    <div className="truncate font-mono text-[11px] text-muted-foreground">
                      From: {selected.from} · To: {selected.to.join(", ")}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {selected.extractedOtps.map((otp) => (
                      <Button
                        key={otp}
                        size="sm"
                        variant="outline"
                        className="h-7 font-mono text-xs text-emerald-400"
                        onClick={async () => {
                          await copyToClipboard(otp);
                          toast.success(`Copied OTP ${otp}`);
                        }}
                      >
                        <KeyRound className="size-3" /> {otp}
                      </Button>
                    ))}
                    <Button size="sm" variant={viewMode === "html" ? "default" : "outline"} className="h-7" onClick={() => setViewMode("html")}>
                      HTML
                    </Button>
                    <Button size="sm" variant={viewMode === "text" ? "default" : "outline"} className="h-7" onClick={() => setViewMode("text")}>
                      Text
                    </Button>
                    <Button size="sm" variant={viewMode === "raw" ? "default" : "outline"} className="h-7" onClick={() => setViewMode("raw")}>
                      <Code2 className="size-3" /> Raw
                    </Button>
                  </div>
                </div>

                <div className="min-h-0 flex-1 overflow-auto p-3">
                  {viewMode === "html" && selected.htmlBody ? (
                    <iframe
                      title="Captured email preview"
                      sandbox=""
                      srcDoc={selected.htmlBody}
                      className="h-full min-h-[420px] w-full rounded border border-border bg-white"
                    />
                  ) : viewMode === "raw" ? (
                    <pre className="whitespace-pre-wrap font-mono text-xs text-foreground/90">{selected.rawSource}</pre>
                  ) : (
                    <pre className="whitespace-pre-wrap font-mono text-xs text-foreground/90">
                      {selected.textBody || selected.htmlBody || "(Empty body)"}
                    </pre>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center text-xs text-muted-foreground">
                Select a captured email on the left to preview rendered HTML, OTP codes, and raw MIME source.
              </div>
            )}
          </div>
        </div>
      </div>
    </ToolShell>
  );
}
