export type NotificationSeverity = "info" | "warning" | "danger" | "success";

export type NotificationType =
  | "STAFF_REQUEST"
  | "EXPIRING_CONTRACT"
  | "OVERDUE_INVOICE"
  | "HIGH_COMPLAINT"
  | "REQUEST_REVIEWED";

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  link: string;
  severity: NotificationSeverity;
  createdAt: string;
}

export interface NotificationSummary {
  pendingRequestCount: number;
  totalCount: number;
  items: NotificationItem[];
}