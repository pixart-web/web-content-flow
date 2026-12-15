import Link from "next/link";

import { readNotificationAction } from "@/features/automation/automation-actions";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { listNotifications } from "@/server/notifications/notification-service";

const when = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

// In-app notifications from rules, scheduled tasks and agents.
export default async function NotificationsPage() {
  const user = await requireUser("/app/notifications");
  const notifications = await listNotifications(getPrisma(), user.id);
  const unread = notifications.filter((item) => !item.readAt).length;
  return (
    <div className="max-w-3xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold">Notifications</h1>
          <p className="text-secondary mt-2">
            {unread ? `${unread} unread.` : "All caught up."} Read notifications
            are removed after 90 days.
          </p>
        </div>
        {unread ? (
          <form action={readNotificationAction.bind(null, {})}>
            <button className="text-link min-h-11 text-sm font-semibold underline underline-offset-2">
              Mark all as read
            </button>
          </form>
        ) : null}
      </header>
      {notifications.length ? (
        <ul className="mt-6 grid gap-3">
          {notifications.map((item) => (
            <li
              className={`border-default rounded-card border p-4 ${item.readAt ? "bg-surface-subtle" : "bg-surface"}`}
              key={item.id}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-secondary text-xs">
                    {when.format(item.createdAt)} UTC
                    {item.readAt ? "" : " · new"}
                  </p>
                  <p className="mt-1 font-semibold break-words">
                    {item.href ? (
                      <Link className="hover:underline" href={item.href}>
                        {item.title}
                      </Link>
                    ) : (
                      item.title
                    )}
                  </p>
                  {item.body ? (
                    <p className="text-secondary mt-1 text-sm whitespace-pre-line">
                      {item.body}
                    </p>
                  ) : null}
                </div>
                {item.readAt ? null : (
                  <form
                    action={readNotificationAction.bind(null, {
                      notificationId: item.id,
                    })}
                  >
                    <button className="text-link min-h-11 text-sm font-semibold underline underline-offset-2">
                      Mark as read
                    </button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-secondary mt-6 text-sm">
          No notifications yet. Workflow rules, scheduled tasks and agents send
          them here.
        </p>
      )}
    </div>
  );
}
