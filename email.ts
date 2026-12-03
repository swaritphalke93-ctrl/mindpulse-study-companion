import { db } from "./db";
import { emailOutbox } from "./db/schema";

type AuthEmailInput = {
  to: string;
  subject: string;
  body: string;
  actionUrl: string;
};

/**
 * Development email transport.
 *
 * Every message is stored in the `email_outbox` table and logged to the
 * server console, so verification and password-reset links are always
 * reachable without a third-party provider. Set `EMAIL_PROVIDER_URL` to
 * forward the same payload to a transactional email service in production.
 */
export async function sendAuthEmail(input: AuthEmailInput) {
  const payload = {
    toEmail: input.to,
    subject: input.subject,
    body: input.body,
    actionUrl: input.actionUrl,
  };

  try {
    await db.insert(emailOutbox).values(payload);
  } catch {
    // The outbox is a convenience, never a hard dependency for sign-in.
  }

  console.info(
    `[mindpulse:email] ${input.subject} -> ${input.to}\n${input.actionUrl}`,
  );

  const providerUrl = process.env.EMAIL_PROVIDER_URL;
  if (providerUrl) {
    await fetch(providerUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(process.env.EMAIL_PROVIDER_KEY
          ? { authorization: `Bearer ${process.env.EMAIL_PROVIDER_KEY}` }
          : {}),
      },
      body: JSON.stringify(payload),
    }).catch(() => undefined);
  }
}
