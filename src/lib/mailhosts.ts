/** Email providers whose server details we already know, so the owner only types an address and a password. */
export const MAIL_HOSTS = {
  hostinger: { name: "Hostinger email", hosts: ["smtp.hostinger.com"], port: 465, password: "Mailbox password", hint: "The password you set for this mailbox in Hostinger." },
  gmail: { name: "Gmail or Google Workspace", hosts: ["smtp.gmail.com"], port: 465, password: "App password", hint: "Not your normal password. Turn on 2-Step Verification in your Google account, then create an app password there." },
  zoho: { name: "Zoho Mail", hosts: ["smtppro.zoho.in", "smtp.zoho.in", "smtp.zoho.com"], port: 465, password: "Password", hint: "If you use 2-step sign-in in Zoho, create an app password there and use that." },
  other: { name: "Another provider", hosts: [] as string[], port: 465, password: "Password", hint: "Your provider lists the server name and port under “SMTP” or “outgoing mail”." },
} as const;
export type MailHost = keyof typeof MAIL_HOSTS;
export const MAIL_PORTS = [465, 587, 2525] as const;
