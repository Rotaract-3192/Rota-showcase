"use client";

import React, { useState, useEffect } from "react";
import GlassPanel from "@/components/GlassPanel";
import { ClipboardList, Terminal, User } from "lucide-react";
import { cn } from "@/lib/utils";
import { auditActorName, describeAuditAction } from "@/lib/audit-log";
import { formatDateTime } from "@/lib/format-date";

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchLogs() {
      try {
        const res = await fetch("/api/admin/audit-logs");
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || "Failed to fetch audit logs");
        }
        
        const { logs: data } = await res.json();
        
        if (data) {
          const mapped = data.map((log: any) => {
            const actorName = auditActorName(log.member_profiles);
            let userActionDesc = describeAuditAction(log);
            
            let severity: "Info" | "Warning" | "Critical" = "Info";
            const action = String(log.action || "").toUpperCase();
            if (action.includes("DELETE") || action.includes("REJECT")) {
              severity = "Warning";
            } else if (action.includes("ERROR") || action.includes("CRITICAL")) {
              severity = "Critical";
            }

            return {
              id: log.id,
              user: actorName,
              action: userActionDesc,
              ip: log.member_profiles?.email || "System",
              timestamp: formatDateTime(log.created_at),
              severity
            };
          });
          setLogs(mapped);
        }
      } catch (err: any) {
        console.error("Failed to fetch audit logs:", err);
        setError(err?.message || "Failed to load audit logs");
      } finally {
        setLoading(false);
      }
    }
    fetchLogs();
  }, []);

  return (
    <div className="flex flex-col gap-6 max-w-[1200px] mx-auto pb-12 animate-fade-in">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-2">
        <div>
          <h1 className="font-headline text-3xl font-bold text-white tracking-tight flex items-center gap-3">
            <ClipboardList className="w-8 h-8 text-electric-blue" />
            Audit Logs
          </h1>
          <p className="text-slate-400 text-sm font-body mt-1">
            Real-time security telemetry and administrative activity logs.
          </p>
        </div>
      </div>

      <GlassPanel className="p-0 border-slate-800/60 bg-navy-dark/40 flex flex-col overflow-hidden">
        <div className="p-5 border-b border-slate-800/60 bg-navy-dark/60">
          <h3 className="font-headline text-lg font-bold text-white flex items-center gap-2">
            <Terminal className="w-5 h-5 text-electric-blue" />
            District Telemetry Console
          </h3>
        </div>

        <div className="flex flex-col divide-y divide-slate-800/40 font-mono text-[11px] leading-relaxed">
          {loading && (
            <div className="p-8 text-center text-slate-500 text-xs">Loading audit logs...</div>
          )}
          {!loading && error && (
            <div className="p-8 text-center text-rose-400 text-xs">{error}</div>
          )}
          {!loading && !error && logs.length === 0 && (
            <div className="p-8 text-center text-slate-500 text-xs">No audit events found.</div>
          )}
          {logs.map((log) => (
            <div key={log.id} className="p-4 hover:bg-slate-800/10 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                <span className={cn(
                  "font-bold uppercase tracking-wider px-2 py-0.5 rounded text-[9px] border self-start sm:self-auto",
                  log.severity === "Info" ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" :
                  log.severity === "Warning" ? "bg-amber-500/10 text-amber-400 border-amber-500/20" :
                  "bg-rose-500/10 text-rose-400 border-rose-500/20 shadow-[0_0_10px_rgba(239,68,68,0.2)]"
                )}>
                  {log.severity}
                </span>
                
                <div className="flex flex-col">
                  <span className="text-slate-300 font-bold flex items-center gap-1">
                    <User className="w-3 h-3 text-slate-500" />
                    {log.user}
                  </span>
                  <span className="text-slate-400 mt-0.5">{log.action}</span>
                </div>
              </div>

              <div className="flex flex-col sm:items-end text-slate-500 text-[10px] font-metadata">
                <span>{log.timestamp}</span>
                <span className="mt-0.5">IP: {log.ip}</span>
              </div>
            </div>
          ))}
        </div>
      </GlassPanel>
    </div>
  );
}
