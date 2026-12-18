import { redirect } from "next/navigation";

export default function AdminLoginRedirectPage() {
  redirect("/?tab=photographer&next=/admin");
}
