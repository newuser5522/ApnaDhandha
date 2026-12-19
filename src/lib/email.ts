type EmailMessage = { to: string; subject: string; html: string; text: string };

export async function sendTransactionalEmail(message: EmailMessage): Promise<"email" | "development_code"> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    if (process.env.NODE_ENV === "development") {
      return "development_code";
    }
    throw new Error("Email is not configured. Set RESEND_API_KEY and EMAIL_FROM before enabling account registration.");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [message.to], subject: message.subject, html: message.html, text: message.text }),
    cache: "no-store",
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.error("Transactional email provider rejected a message.", response.status, detail.slice(0, 500));
    throw new Error("We could not send the verification email. Please try again later.");
  }

  return "email";
}
