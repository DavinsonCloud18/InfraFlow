import { X } from 'lucide-react';
import {
  APPLICABILITY_META,
  EXECUTION_METHOD_META,
  TEST_RESULT_META,
  formatTestAge,
} from '@/modules/testing/constants';
import type { NetworkTestDto } from '@/modules/testing/types';
import { cn } from '@/utils/cn';

interface TestRecordDetailModalProps {
  record: NetworkTestDto | null;
  onClose: () => void;
}

export function TestRecordDetailModal({ record, onClose }: TestRecordDetailModalProps) {
  if (!record) return null;

  const resultMeta = TEST_RESULT_META[record.result];
  const methodMeta = EXECUTION_METHOD_META[record.execution_method];
  const appMeta = record.applicability ? APPLICABILITY_META[record.applicability] : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Network test details"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col rounded-xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">Network Test Record</h2>
            <span
              className={cn(
                'rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                resultMeta.badgeClass,
              )}
            >
              {resultMeta.label}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close test details"
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Execution Context */}
          <section className="rounded-lg border border-border bg-background p-3.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Execution Context (Immutable Snapshot)
            </h3>
            <dl className="mt-2 grid grid-cols-2 gap-3">
              <div>
                <dt className="text-muted-foreground">Execution Method</dt>
                <dd className="mt-0.5">
                  <span
                    className={cn(
                      'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                      methodMeta.badgeClass,
                    )}
                  >
                    {methodMeta.label}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Execution Origin</dt>
                <dd className="mt-0.5 font-semibold text-foreground">{record.execution_origin}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Applicability</dt>
                <dd className="mt-0.5">
                  {appMeta ? (
                    <span
                      className={cn(
                        'inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold',
                        appMeta.badgeClass,
                      )}
                      title={appMeta.description}
                    >
                      {appMeta.label}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Standalone Server Check</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Source IP Snapshot</dt>
                <dd className="mt-0.5 font-mono text-foreground">
                  {record.source_ip_snapshot ?? '—'}
                </dd>
              </div>
            </dl>
            {appMeta && record.applicability !== 'direct' ? (
              <p className="mt-2.5 rounded border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] text-blue-800">
                {appMeta.description}
              </p>
            ) : null}
          </section>

          {/* Target & Protocol */}
          <section className="rounded-lg border border-border bg-background p-3.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Target &amp; Protocol
            </h3>
            <dl className="mt-2 grid grid-cols-2 gap-3">
              <div>
                <dt className="text-muted-foreground">Destination IP (Tested)</dt>
                <dd className="mt-0.5 font-mono font-semibold text-foreground">
                  {record.destination_ip}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Test Type &amp; Port</dt>
                <dd className="mt-0.5 font-mono font-semibold uppercase text-foreground">
                  {record.test_type}
                  {record.destination_port != null ? ` : ${record.destination_port}` : ''}
                </dd>
              </div>
              {record.connection_id ? (
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Documented Connection</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {record.connection_source_name && record.connection_destination_name
                      ? `${record.connection_source_name} → ${record.connection_destination_name}`
                      : record.connection_name ?? record.connection_id}
                  </dd>
                </div>
              ) : null}
              {record.target_component_name ? (
                <div className="col-span-2">
                  <dt className="text-muted-foreground">Target Component</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    {record.target_component_name}
                  </dd>
                </div>
              ) : null}
            </dl>
          </section>

          {/* Outcome & Metrics */}
          <section className="rounded-lg border border-border bg-background p-3.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Outcome &amp; Measurements
            </h3>
            <dl className="mt-2 grid grid-cols-3 gap-3">
              <div>
                <dt className="text-muted-foreground">Response Time</dt>
                <dd className="mt-0.5 font-mono text-foreground">
                  {record.response_time_ms != null ? `${record.response_time_ms} ms` : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Packet Loss</dt>
                <dd className="mt-0.5 font-mono text-foreground">
                  {record.packet_loss_percent != null ? `${record.packet_loss_percent}%` : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Attempts</dt>
                <dd className="mt-0.5 font-mono text-foreground">{record.attempts ?? '—'}</dd>
              </div>
            </dl>

            {record.error_code || record.error_message ? (
              <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                {record.error_code ? (
                  <p className="font-mono font-semibold">{record.error_code}</p>
                ) : null}
                {record.error_message ? <p className="mt-0.5">{record.error_message}</p> : null}
              </div>
            ) : null}

            {record.notes ? (
              <div className="mt-3">
                <p className="text-muted-foreground">Notes</p>
                <p className="mt-0.5 whitespace-pre-wrap text-foreground">{record.notes}</p>
              </div>
            ) : null}
          </section>

          {/* Timestamps (tested_at kept distinct from created_at / updated_at) */}
          <section className="rounded-lg border border-border bg-background p-3.5">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Timestamps
            </h3>
            <dl className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">Tested At (Actual Execution)</dt>
                <dd className="font-mono text-[11px] text-foreground">
                  {new Date(record.tested_at).toLocaleString()} ({formatTestAge(record.tested_at)})
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Recorded At (Created)</dt>
                <dd className="font-mono text-[11px] text-foreground">
                  {new Date(record.created_at).toLocaleString()}
                </dd>
              </div>
            </dl>
          </section>
        </div>

        <div className="flex justify-end border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border border-border bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
