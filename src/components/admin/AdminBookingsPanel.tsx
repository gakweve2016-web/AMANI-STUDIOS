import React, { useMemo, useState } from 'react';
import { Download, Eye, Mail, Trash2, X } from 'lucide-react';
import { useCms } from '../../context/CmsContext';
import { formatTimestamp } from '../../lib/validation';
import type { BookingRequest, BookingStatus } from '../../types/cms';

interface AdminBookingsPanelProps {
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const STATUS_OPTIONS: BookingStatus[] = ['Pending', 'Confirmed', 'Completed', 'Cancelled'];

function statusColor(status: BookingStatus) {
  if (status === 'Confirmed') {
    return 'text-[var(--studio-success-text)] bg-[var(--studio-success-bg)] border-[var(--studio-success-border)]';
  }
  if (status === 'Completed') {
    return 'text-[var(--studio-info-text)] bg-[var(--studio-info-bg)] border-[var(--studio-info-border)]';
  }
  if (status === 'Cancelled') {
    return 'text-[var(--studio-error-text)] bg-[var(--studio-error-bg)] border-[var(--studio-error-border)]';
  }
  return 'text-[var(--studio-warning-text)] bg-[var(--studio-warning-bg)] border-[var(--studio-warning-border)]';
}

export function AdminBookingsPanel({ onNotify }: AdminBookingsPanelProps) {
  const { bookings, updateBookingStatus, deleteBooking, getAuthToken } = useCms();

  const [statusFilter, setStatusFilter] = useState<'All' | BookingStatus>('All');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<BookingRequest | null>(null);
  const [notesDraft, setNotesDraft] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<BookingRequest | null>(null);

  const filtered = useMemo(() => {
    return bookings.filter((b) => {
      if (statusFilter !== 'All' && b.status !== statusFilter) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        b.fullName.toLowerCase().includes(q) ||
        b.email.toLowerCase().includes(q) ||
        b.service.toLowerCase().includes(q) ||
        b.location.toLowerCase().includes(q)
      );
    });
  }, [bookings, statusFilter, search]);

  const handleStatusUpdate = async (booking: BookingRequest, nextStatus: BookingStatus, sendEmail: boolean) => {
    setBusyId(booking.id);
    try {
      await updateBookingStatus(
        booking.id,
        nextStatus,
        selected?.id === booking.id ? notesDraft : booking.adminNotes
      );

      if (sendEmail && (nextStatus === 'Confirmed' || nextStatus === 'Cancelled' || nextStatus === 'Completed')) {
        const token = await getAuthToken();
        const res = await fetch('/api/admin/booking-email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            customerEmail: booking.email,
            customerName: booking.fullName,
            service: booking.service,
            eventDate: booking.eventDate,
            status: nextStatus,
            note: selected?.id === booking.id ? notesDraft : booking.adminNotes,
          }),
        });
        const emailResult = (await res.json()) as {
          configured?: boolean;
          delivered?: boolean;
          reason?: string;
        };

        if (!emailResult.configured) {
          onNotify(
            'success',
            `Status updated to ${nextStatus}. Email not sent because Hostinger SMTP secret (SMTP_PASS) is not configured on the server.`
          );
        } else if (emailResult.delivered) {
          onNotify('success', `Status updated to ${nextStatus} and customer notification email sent.`);
        } else {
          onNotify('error', `Status saved as ${nextStatus}, but email failed: ${emailResult.reason || 'Hostinger SMTP error'}`);
        }
      } else {
        onNotify('success', `Booking marked as ${nextStatus}.`);
      }

      if (selected?.id === booking.id) {
        setSelected({ ...booking, status: nextStatus, adminNotes: notesDraft });
      }
    } catch {
      onNotify('error', 'Failed to update booking status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'ID',
      'Full Name',
      'Email',
      'Phone',
      'Service',
      'Event Date',
      'Preferred Time',
      'Location',
      'Budget',
      'Status',
      'Details',
    ];
    const escapeCsv = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
    const rows = filtered.map((b) =>
      [
        b.id,
        b.fullName,
        b.email,
        b.phone,
        b.service,
        b.eventDate,
        b.preferredTime || '',
        b.location,
        b.budget || '',
        b.status,
        b.details || '',
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `amani-studio-bookings-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-[var(--studio-ink)]">Bookings &amp; Appointments</h2>
            <p className="text-xs text-[var(--studio-ink-subtle)] mt-0.5">
              Review incoming requests, manage approval status, dispatch confirmation emails, or export records.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 border border-[var(--studio-border-strong)] hover:bg-[var(--studio-surface-muted)] disabled:opacity-50 text-xs font-medium text-[var(--studio-ink)] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV ({filtered.length})</span>
          </button>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-[var(--studio-border)]">
          <div className="flex flex-wrap items-center gap-1">
            {(['All', ...STATUS_OPTIONS] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  statusFilter === st
                    ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)]'
                    : 'bg-[var(--studio-surface-muted)] text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search client, service, location..."
            className="px-3 py-1.5 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-xs min-w-[230px]"
          />
        </div>
      </div>

      <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-[var(--studio-ink-subtle)]">
            No booking requests match the current filter.
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[var(--studio-border)] bg-[var(--studio-surface-muted)] text-xs font-mono uppercase text-[var(--studio-ink-muted)]">
                <th className="py-3 px-4">Client</th>
                <th className="py-3 px-4">Service</th>
                <th className="py-3 px-4">Event Date</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Submitted</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--studio-border)]">
              {filtered.map((b) => (
                <tr key={b.id} className="hover:bg-[var(--studio-surface-muted-50)]">
                  <td className="py-3 px-4">
                    <p className="font-medium text-[var(--studio-ink)]">{b.fullName}</p>
                    <p className="text-xs text-[var(--studio-ink-subtle)]">{b.email}</p>
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-[var(--studio-ink)]">{b.service}</td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-[var(--studio-ink-secondary)]">
                    {b.eventDate} {b.preferredTime ? `· ${b.preferredTime}` : ''}
                  </td>
                  <td className="py-3 px-4 text-xs text-[var(--studio-ink-muted)] max-w-[180px] truncate">
                    {b.location}
                  </td>
                  <td className="py-3 px-4">
                    <span className={`inline-block px-2 py-0.5 text-xs font-medium border ${statusColor(b.status)}`}>
                      {b.status}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs tabular-nums text-[var(--studio-ink-subtle)]">
                    {formatTimestamp(b.createdAt)}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelected(b);
                          setNotesDraft(b.adminNotes || '');
                        }}
                        title="Inspect & Manage Booking"
                        className="p-1.5 text-[var(--studio-ink-secondary)] hover:text-[var(--studio-bronze)] cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(b)}
                        title="Delete Request"
                        className="p-1.5 text-[var(--studio-ink-secondary)] hover:text-[#DC2626] dark:hover:text-[#F87171] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Booking Detail & Email Action Modal */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[var(--studio-border)] pb-4">
              <div>
                <p className="text-xs font-mono text-[var(--studio-ink-subtle)]">Booking ID: {selected.id}</p>
                <h3 className="text-xl font-semibold text-[var(--studio-ink)] mt-1">{selected.fullName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="p-1 text-[var(--studio-ink-muted)] hover:text-[var(--studio-ink)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <span className="block text-xs text-[var(--studio-ink-subtle)]">Email</span>
                <span className="font-medium text-[var(--studio-ink)]">{selected.email}</span>
              </div>
              <div>
                <span className="block text-xs text-[var(--studio-ink-subtle)]">Phone</span>
                <span className="font-medium text-[var(--studio-ink)]">{selected.phone}</span>
              </div>
              <div>
                <span className="block text-xs text-[var(--studio-ink-subtle)]">Service Required</span>
                <span className="font-medium text-[var(--studio-ink)]">{selected.service}</span>
              </div>
              <div>
                <span className="block text-xs text-[var(--studio-ink-subtle)]">Date &amp; Time</span>
                <span className="font-mono font-medium text-[var(--studio-ink)]">
                  {selected.eventDate} {selected.preferredTime}
                </span>
              </div>
              <div>
                <span className="block text-xs text-[var(--studio-ink-subtle)]">Location</span>
                <span className="text-[var(--studio-ink)]">{selected.location}</span>
              </div>
              <div>
                <span className="block text-xs text-[var(--studio-ink-subtle)]">Estimated Budget</span>
                <span className="font-mono text-[var(--studio-ink)]">{selected.budget || 'Not specified'}</span>
              </div>
            </div>

            <div className="bg-[var(--studio-surface-muted)] border border-[var(--studio-border)] p-4 text-sm">
              <p className="text-xs font-medium text-[var(--studio-ink-subtle)] mb-1">Client Project Details</p>
              <p className="text-[var(--studio-ink)] whitespace-pre-wrap">
                {selected.details || 'No additional project notes provided.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--studio-ink-secondary)] mb-1.5">
                Administrator Notes (included if sending status email)
              </label>
              <textarea
                rows={3}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                maxLength={1000}
                placeholder="Add crew assignment, deposit instructions, or scheduling note..."
                className="w-full px-3 py-2 border border-[var(--studio-border-strong)] bg-[var(--studio-surface-muted)] text-[var(--studio-ink)] placeholder:text-[var(--studio-ink-subtle)] text-sm"
              />
            </div>

            <div className="border-t border-[var(--studio-border)] pt-4 space-y-3">
              <p className="text-xs font-medium text-[var(--studio-ink-secondary)]">Update Status</p>
              <div className="flex flex-wrap gap-2">
                {STATUS_OPTIONS.map((st) => (
                  <button
                    key={st}
                    type="button"
                    disabled={busyId === selected.id}
                    onClick={() => void handleStatusUpdate(selected, st, false)}
                    className={`px-3.5 py-2 text-xs font-medium border cursor-pointer ${
                      selected.status === st
                        ? 'bg-[var(--studio-primary-bg)] text-[var(--studio-primary-text)] border-[var(--studio-primary-bg)]'
                        : 'bg-[var(--studio-surface)] text-[var(--studio-ink)] border-[var(--studio-border-strong)] hover:bg-[var(--studio-surface-muted)]'
                    }`}
                  >
                    Mark {st}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  disabled={busyId === selected.id}
                  onClick={() => void handleStatusUpdate(selected, 'Confirmed', true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#166534] hover:bg-[#14532D] text-white text-xs font-semibold cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Confirm &amp; Email Customer</span>
                </button>
                <button
                  type="button"
                  disabled={busyId === selected.id}
                  onClick={() => void handleStatusUpdate(selected, 'Cancelled', true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-xs font-semibold cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Cancel &amp; Email Customer</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
        >
          <div className="bg-[var(--studio-surface)] border border-[var(--studio-border)] max-w-md w-full p-6 space-y-4">
            <h3 className="text-base font-semibold text-[var(--studio-ink)]">Delete Booking Request</h3>
            <p className="text-sm text-[var(--studio-ink-muted)]">
              Permanently remove the booking request from <strong className="text-[var(--studio-ink)]">{confirmDelete.fullName}</strong>?
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 border border-[var(--studio-border-strong)] text-xs font-medium text-[var(--studio-ink)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await deleteBooking(confirmDelete.id);
                    onNotify('success', 'Booking request deleted.');
                    setConfirmDelete(null);
                  } catch {
                    onNotify('error', 'Failed to delete booking.');
                  }
                }}
                className="px-4 py-2 bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
