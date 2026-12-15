import {
  connectWordPressAction,
  disconnectWordPressAction,
} from "@/features/wordpress/wordpress-actions";
import { WordPressConnectForm } from "@/features/wordpress/wordpress-forms";
import { requireUser } from "@/server/auth/require-user";
import { getPrisma } from "@/server/db/prisma";
import { getWordPressSettings } from "@/server/wordpress/wordpress-settings";

// Settings → WordPress: one site, connected with an Application Password
// through the core REST API. No plugin on the site.
export default async function WordPressSettingsPage() {
  const user = await requireUser("/app/settings/wordpress");
  const settings = await getWordPressSettings(getPrisma(), user.id);
  return (
    <div className="max-w-2xl">
      <header>
        <p className="text-secondary text-sm">Settings</p>
        <h1 className="font-display mt-1 text-3xl font-semibold">WordPress</h1>
        <p className="text-secondary mt-3">
          Send content to your WordPress site as a draft, publish it or schedule
          it. Web Content Flow uses the WordPress REST API with an Application
          Password; nothing is installed on the site.
        </p>
      </header>
      <section className="border-default bg-surface rounded-card mt-8 border p-5">
        <h2 className="font-display text-xl font-semibold">
          {settings.configured ? "Connected site" : "Connect a site"}
        </h2>
        {settings.configured ? (
          <div className="mt-2 text-sm">
            <p>
              <a
                className="text-link underline underline-offset-2"
                href={settings.siteUrl}
                rel="noreferrer"
                target="_blank"
              >
                {settings.siteUrl}
              </a>{" "}
              · {settings.userDisplayName ?? settings.username}
            </p>
            <form action={disconnectWordPressAction} className="mt-3">
              <button className="text-link text-sm font-semibold underline underline-offset-2">
                Disconnect
              </button>
            </form>
            <p className="text-secondary mt-4">
              To change the site or the password, connect again below.
            </p>
          </div>
        ) : null}
        <WordPressConnectForm
          action={connectWordPressAction}
          {...(settings.configured
            ? { siteUrl: settings.siteUrl, username: settings.username }
            : {})}
        />
      </section>
    </div>
  );
}
