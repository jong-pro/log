import { getDictionary } from "../../dictionaries";
import { NarrowPage } from "@/components/auth/ui";
import { NewPasswordForm } from "@/components/auth/new-password-form";

/** Reached from the password-reset email (session set by /auth/callback). */
export default async function NewPasswordPage({ params }: PageProps<"/[lang]/account/password">) {
  const [{ lang }, dict] = await Promise.all([params, getDictionary()]);
  return (
    <NarrowPage>
      <NewPasswordForm lang={lang} t={dict.auth} />
    </NarrowPage>
  );
}
