import "server-only";
import { isDemo } from "./demo";

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var ${name}`);
  return value;
}

export const env = {
  get serviceAccountKey() {
    return required("GOOGLE_SERVICE_ACCOUNT_KEY");
  },
  get sessionSecret() {
    return isDemo() && !process.env.SESSION_SECRET ? "demo-secret" : required("SESSION_SECRET");
  },
};
