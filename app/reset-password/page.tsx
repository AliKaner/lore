import { Suspense } from "react";
import ResetPasswordForm from "@/components/ResetPasswordForm";

// useSearchParams needs a Suspense boundary on a prerendered page.
export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm />
    </Suspense>
  );
}
