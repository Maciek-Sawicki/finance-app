import { useState } from "react";
import { isAxiosError } from "axios";
import { Link } from "react-router-dom";
import { PasswordField } from "@/components/PasswordField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { useAuth } from "@/contexts/AuthContext";

export default function SignIn() {
  const { signIn } = useAuth();
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (sending) return;
    setSending(true);
    setError("");
    try {
      await signIn(login.trim(), password); // AuthLayout then opens the app
    } catch (err) {
      const status = isAxiosError(err) ? err.response?.status : undefined;
      setError(
        status === 401 ? "Wrong email, username or password."
        : status === 429 ? "Too many attempts. Try again in 15 minutes."
        : "Could not sign you in. Check your connection and try again."
      );
      setSending(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h1 className="mb-6 text-2xl font-semibold tracking-tight">Sign in</h1>
      <div>
        <Label htmlFor="login">Email or username</Label>
        <Input id="login" autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus required value={login} onChange={(e) => setLogin(e.target.value)} />
      </div>
      <PasswordField id="password" label="Password" autoComplete="current-password" required value={password} onChange={setPassword} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={sending}>
        {sending && <Spinner />}
        Sign in
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        New here? <Link to="/signup" className="font-medium text-primary underline-offset-4 hover:underline">Create an account</Link>
      </p>
    </form>
  );
}
