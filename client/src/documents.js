export const DOCUMENT_TYPES = {
  quotation: {
    label: 'Quotation',
    plural: 'Quotations',
    icon: 'quote',
    dateLabel: 'Valid until',
    statuses: ['draft', 'sent', 'accepted', 'declined', 'expired'],
  },
  invoice: {
    label: 'Invoice',
    plural: 'Invoices',
    icon: 'invoice',
    dateLabel: 'Due date',
    statuses: ['draft', 'sent', 'paid', 'overdue', 'cancelled'],
  },
};

export const STATUS_LABELS = {
  draft: 'Draft',
  sent: 'Sent',
  accepted: 'Accepted',
  declined: 'Declined',
  expired: 'Expired',
  paid: 'Paid',
  overdue: 'Overdue',
  cancelled: 'Cancelled',
};

export function statusLabel(status) {
  return STATUS_LABELS[status] || status;
}

export function statusClass(status) {
  return `badge status-${status}`;
}
