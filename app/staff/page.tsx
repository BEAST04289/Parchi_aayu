import type { Metadata } from "next";
import StaffApp from "@/components/staff/StaffApp";
import { isUsingDemoPasscodeDefault, LOCAL_DEMO_PASSCODE } from "@/lib/auth";

export const metadata: Metadata = { title: "Parchi · Staff workspace" };
// Rendered per request so the optional judges' passcode hint follows the server's current env.
export const dynamic = "force-dynamic";

export default function StaffPage() {
  // Show the passcode hint when explicitly enabled or when running keyless local/Docker demo defaults.
  const demoPasscode = process.env.STAFF_PASSCODE
    ? (process.env.SHOW_DEMO_PASSCODE === "1" ? process.env.STAFF_PASSCODE : null)
    : (isUsingDemoPasscodeDefault() ? LOCAL_DEMO_PASSCODE : null);
  return <StaffApp demoPasscode={demoPasscode} />;
}
