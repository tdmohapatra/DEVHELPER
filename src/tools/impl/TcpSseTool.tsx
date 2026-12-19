import { useCallback, useEffect, useRef, useState } from "react";
import { Radio, Send, Play, Square, Trash2, TerminalSquare } from "lucide-react";
import { ToolShell } from "@/components/ToolShell";
import { NativeNotice } from "@/components/NativeNotice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { CopyButton } from "@/components/CopyButton";
import { toast } from "@/components/ui/toast";
import { invokeNative, isTauri } from "@/lib/platform";
import { usePlatformStore } from "@/stores/usePlatformStore";

interface SseEvent {
  id: string;
  at: number;
  event: string;
  eventId: string;
  data: string;
}

interface TcpExchangeResult {
  ok: boolean;
  durationMs: number;
  sentBytes: number;
  responseText: string;
  responseHex: string;
  responseBytes: number;
}

interface TcpFrameCapture {
  id: string;
  at: number;
  peer: string;
  textPreview: string;
  hexPreview: string;
  byteLen: number;
}

interface TcpListenerStatus {
  running: boolean;
  port: number | null;
  captureCount: number;
}

export function TcpSseTool() {
  const { setToolSnapshot } = usePlatformStore();

  const [tab, setTab] = useState<"sse" | "tcp">("sse");

  // SSE client state
  const [sseUrl, setSseUrl] = useState("http://localhost:5000/events");
  const [sseHeaders, setSseHeaders] = useState("{}");
  const [sseStreaming, setSseStreaming] = useState(false);
  const [sseEvents, setSseEvents] = useState<SseEvent[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  // TCP / MLLP state
  const [tcpHost, setTcpHost] = useState("127.0.0.1");
  const [tcpPort, setTcpPort] = useState("9100");
  const [tcpPayload, setTcpPayload] = useState("MSH|^~\\&|LAB|HOSP|HIS|HOSP|202612051030||ORU^R01|MSG01|P|2.5\rPID|1||12345");
  const [isHex, setIsHex] = useState(false);
  const [mllpWrap, setMllpWrap] = useState(true);
  const [tcpResp, setTcpResp] = useState<TcpExchangeResult | null>(null);

  // Local TCP Echo / Capture Listener
  const [listenPort, setListenPort] = useState("9100");
  const [echoReply, setEchoReply] = useState("MSA|AA|MSG01");
  const [tcpStatus, setTcpStatus] = useState<TcpListenerStatus>({ running: false, port: null, captureCount: 0 });
  const [captures, setCaptures] = useState<TcpFrameCapture[]>([]);

  const refreshTcp = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const [st, list] = await Promise.all([
        invokeNative<TcpListenerStatus>("tcp_echo_status"),
        invokeNative<TcpFrameCapture[]>("list_tcp_captures"),
      ]);
      setTcpStatus(st);
      setCaptures(list);
    } catch {
      // ignore poll error
    }
  }, []);

  useEffect(() => {
    void refreshTcp();
    const timer = setInterval(() => void refreshTcp(), 2500);
    return () => clearInterval(timer);
  }, [refreshTcp]);

  const startSse = async () => {
    if (sseStreaming) {
      abortRef.current?.abort();
      setSseStreaming(false);
      return;
    }
    setSseEvents([]);
    setSseStreaming(true);
    const ac = new AbortController();
    abortRef.current = ac;

    try {
      let headers: Record<string, string> = {};
      try {
        headers = JSON.parse(sseHeaders || "{}");
      } catch {
        headers = {};
      }
      const res = await fetch(sseUrl, {
        headers: { Accept: "text/event-stream", ...headers },
        signal: ac.signal,
      });
      if (!res.body) throw new Error(`HTTP ${res.status} — no stream body`);
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const blocks = buf.split(/\r?\n\r?\n/);
        buf = blocks.pop() ?? "";
        for (const block of blocks) {
          if (!block.trim()) continue;
          let evName = "message";
          let evId = "";
          const dataLines: string[] = [];
          for (const line of block.split(/\r?\n/)) {
            if (line.startsWith("event:")) evName = line.slice(6).trim();
            else if (line.startsWith("id:")) evId = line.slice(3).trim();
            else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
          }
          const ev: SseEvent = {
            id: `${Date.now()}-${Math.random()}`,
            at: Date.now(),
            event: evName,
            eventId: evId,
            data: dataLines.join("\n") || block,
          };
          setSseEvents((prev) => [ev, ...prev].slice(0, 300));
        }
      }
      toast.info("SSE stream closed by server");
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) {
        toast.error(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setSseStreaming(false);
    }
  };

  const sendTcp = async () => {
    if (!isTauri()) return toast.error("Raw TCP Workbench requires DevHelper Desktop (Tauri).");
    try {
      const res = await invokeNative<TcpExchangeResult>("raw_tcp_exchange", {
        host: tcpHost,
        port: Number(tcpPort) || 9100,
        payload: tcpPayload,
        isHex,
        mllpWrap,
        timeoutMs: 3000,
      });
      setTcpResp(res);
      setToolSnapshot("tcp-sse-workbench", {
        summary: `TCP ${tcpHost}:${tcpPort} -> ${res.responseBytes} bytes (${res.durationMs}ms)`,
        payload: res.responseText || res.responseHex,
      });
      toast.success(`Sent ${res.sentBytes}B · Received ${res.responseBytes}B (${res.durationMs} ms)`);
      await refreshTcp();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  const toggleTcpListener = async () => {
    if (!isTauri()) return;
    try {
      if (tcpStatus.running) {
        const st = await invokeNative<TcpListenerStatus>("stop_tcp_echo_listener");
        setTcpStatus(st);
        toast.info("TCP Listener stopped");
      } else {
        const st = await invokeNative<TcpListenerStatus>("start_tcp_echo_listener", {
          port: Number(listenPort) || 9100,
          replyText: echoReply,
        });
        setTcpStatus(st);
        toast.success(`TCP Capture Listener bound to 127.0.0.1:${st.port}`);
      }
      await refreshTcp();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <ToolShell
      toolId="tcp-sse-workbench"
      title="SSE Stream & Raw TCP / MLLP Workbench"
      description="Inspect live Server-Sent Events (text/event-stream / AI streams) and exchange raw ASCII, Hex, or HL7 MLLP frames over TCP sockets."
      fullBleed
      actions={
        <div className="flex items-center gap-1.5">
          <Button size="sm" variant={tab === "sse" ? "default" : "outline"} onClick={() => setTab("sse")}>
            <Radio className="size-3.5" /> SSE Event Stream ({sseEvents.length})
          </Button>
          <Button size="sm" variant={tab === "tcp" ? "default" : "outline"} onClick={() => setTab("tcp")}>
            <TerminalSquare className="size-3.5" /> Raw TCP &amp; HL7 MLLP
          </Button>
        </div>
      }
    >
      {tab === "sse" ? (
        <div className="flex h-full min-h-0 flex-col p-3 gap-3">
          <div className="flex flex-wrap gap-2">
            <Input value={sseUrl} onChange={(e) => setSseUrl(e.target.value)} placeholder="https://api.example.com/v1/stream" className="h-8 flex-1 font-mono text-xs" />
            <Button size="sm" variant={sseStreaming ? "destructive" : "default"} onClick={() => void startSse()}>
              {sseStreaming ? <Square className="size-3.5" /> : <Play className="size-3.5" />}
              {sseStreaming ? "Disconnect" : "Connect SSE"}
            </Button>
            <Button size="sm" variant="outline" onClick={() => setSseEvents([])}>
              <Trash2 className="size-3.5" /> Clear
            </Button>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Headers JSON:</span>
            <Input value={sseHeaders} onChange={(e) => setSseHeaders(e.target.value)} className="h-7 flex-1 font-mono text-xs" />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-border bg-zinc-950/80 p-2.5 space-y-2">
            {sseEvents.map((ev) => (
              <div key={ev.id} className="rounded border border-border/60 bg-card/50 p-2 text-xs space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="font-mono text-[10px]">{ev.event}</Badge>
                  {ev.eventId && <span className="font-mono text-[10px] text-muted-foreground">id={ev.eventId}</span>}
                  <span className="ml-auto text-[10px] text-muted-foreground">{new Date(ev.at).toLocaleTimeString()}</span>
                </div>
                <pre className="whitespace-pre-wrap font-mono text-[11px] text-emerald-300">{ev.data}</pre>
              </div>
            ))}
            {sseEvents.length === 0 && (
              <div className="py-12 text-center text-xs text-muted-foreground">
                Connect to any `text/event-stream` endpoint (AI token streams, live server logs, notifications) to inspect events line by line.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="flex h-full min-h-0 flex-col p-3 gap-3">
          {!isTauri() && <NativeNotice what="Raw TCP sockets and local capture listener" />}
          <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-2">
            {/* Outbound TCP Client */}
            <div className="flex min-h-0 flex-col rounded-lg border border-border bg-card p-3 gap-2.5 text-xs">
              <div className="font-semibold">TCP Socket Client</div>
              <div className="flex flex-wrap items-center gap-2">
                <Input value={tcpHost} onChange={(e) => setTcpHost(e.target.value)} placeholder="Host" className="h-8 flex-1 font-mono text-xs" />
                <Input value={tcpPort} onChange={(e) => setTcpPort(e.target.value)} placeholder="Port" className="h-8 w-24 font-mono text-xs" />
                <label className="flex items-center gap-1">
                  <input type="checkbox" checked={isHex} onChange={(e) => setIsHex(e.target.checked)} /> Hex
                </label>
                <label className="flex items-center gap-1" title="Wrap payload with HL7 MLLP framing (0x0B ... 0x1C 0x0D)">
                  <input type="checkbox" checked={mllpWrap} onChange={(e) => setMllpWrap(e.target.checked)} /> HL7 MLLP
                </label>
                <Button size="sm" onClick={() => void sendTcp()}>
                  <Send className="size-3.5" /> Send Frame
                </Button>
              </div>
              <Textarea mono value={tcpPayload} onChange={(e) => setTcpPayload(e.target.value)} className="h-36 text-xs" />
              {tcpResp && (
                <div className="min-h-0 flex-1 overflow-auto rounded border border-border bg-zinc-950/80 p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <Badge variant="success">{tcpResp.responseBytes} bytes · {tcpResp.durationMs}ms</Badge>
                    <CopyButton value={tcpResp.responseText || tcpResp.responseHex} size="sm" variant="ghost" />
                  </div>
                  <div className="font-mono text-[11px] whitespace-pre-wrap text-emerald-300">{tcpResp.responseText || "(binary)"}</div>
                  <div className="font-mono text-[10px] text-muted-foreground break-all">{tcpResp.responseHex}</div>
                </div>
              )}
            </div>

            {/* Embedded TCP Echo / Capture Server */}
            <div className="flex min-h-0 flex-col rounded-lg border border-border bg-card p-3 gap-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold">Local TCP Capture / Echo Server</span>
                <Badge variant={tcpStatus.running ? "success" : "outline"}>
                  {tcpStatus.running ? `:${tcpStatus.port}` : "Stopped"}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                <Input value={listenPort} onChange={(e) => setListenPort(e.target.value)} disabled={tcpStatus.running} className="h-8 w-24 font-mono text-xs" placeholder="9100" />
                <Input value={echoReply} onChange={(e) => setEchoReply(e.target.value)} className="h-8 flex-1 font-mono text-xs" placeholder="Auto reply text (blank = echo)" />
                <Button size="sm" variant={tcpStatus.running ? "destructive" : "default"} onClick={() => void toggleTcpListener()}>
                  {tcpStatus.running ? "Stop" : "Listen"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void invokeNative("clear_tcp_captures").then(refreshTcp)}>
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto space-y-1.5">
                {captures.map((cap) => (
                  <div key={cap.id} className="rounded border border-border/60 bg-zinc-950/70 p-2 space-y-1">
                    <div className="flex justify-between text-[10px] text-muted-foreground">
                      <span>{cap.peer} · {cap.byteLen}B</span>
                      <span>{new Date(cap.at).toLocaleTimeString()}</span>
                    </div>
                    <pre className="whitespace-pre-wrap font-mono text-[11px] text-sky-300">{cap.textPreview}</pre>
                    <div className="font-mono text-[10px] text-muted-foreground break-all">{cap.hexPreview}</div>
                  </div>
                ))}
                {captures.length === 0 && (
                  <p className="py-10 text-center text-muted-foreground">Start listener to capture raw TCP / HL7 MLLP packets sent to 127.0.0.1:{listenPort}.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </ToolShell>
  );
}
