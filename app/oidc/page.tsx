import { redirect } from "next/navigation";

export default function OidcPage() {
  redirect("/oidc/setup");
}
