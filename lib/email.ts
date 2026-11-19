import "server-only";

// App code imports the email layer from here so it can never end up in a client bundle.
export { sendEmail, type EmailOptions, type EmailResult } from "./email-core";
