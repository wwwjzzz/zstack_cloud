"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, api } from "@/lib/client-api";
import { ADMIN_ACCOUNT, ADMIN_PASSWORD, DEMO_ACCOUNT, DEMO_ENDPOINT, DEMO_PASSWORD } from "@/lib/demo-user";

export function LoginForm() {
  const router = useRouter();
  const [endpoint, setEndpoint] = useState("http://192.168.0.10:8080");
  const [accountName, setAccountName] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const savedEndpoint = localStorage.getItem("zstack.endpoint");
      const savedAccount = localStorage.getItem("zstack.account");
      if (savedEndpoint) setEndpoint(savedEndpoint);
      if (savedAccount) setAccountName(savedAccount);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function signIn(nextEndpoint: string, nextAccount: string, nextPassword: string) {
    setError("");
    setPending(true);
    try {
      const session = await api<{ role?: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          endpoint: nextEndpoint,
          accountName: nextAccount,
          password: nextPassword,
        }),
      });
      localStorage.setItem("zstack.endpoint", nextEndpoint);
      localStorage.setItem("zstack.account", nextAccount);
      router.replace(session.role === "admin" ? "/admin" : "/");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Не удалось войти");
    } finally {
      setPending(false);
    }
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    await signIn(endpoint, accountName, password);
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)} className="grid gap-3">
      <label className="grid gap-2 text-sm">
        <span className="text-muted">Адрес узла управления</span>
        <input
          required
          name="endpoint"
          autoComplete="url"
          value={endpoint}
          onChange={(event) => setEndpoint(event.target.value)}
          className="field"
          placeholder="http://192.168.0.10:8080"
        />
      </label>
      <label className="grid gap-2 text-sm">
        <span className="text-muted">Учётная запись</span>
        <input
          required
          name="account"
          autoComplete="username"
          value={accountName}
          onChange={(event) => setAccountName(event.target.value)}
          className="field"
        />
      </label>
      <label className="grid gap-2 text-sm">
        <span className="text-muted">Пароль</span>
        <input
          required
          name="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="field"
        />
      </label>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={pending} className="btn-primary mt-1">
        {pending ? "Проверяем вход…" : "Войти"}
      </button>
      <button
        type="button"
        disabled={pending}
        className="btn-ghost"
        onClick={() => void signIn(DEMO_ENDPOINT, DEMO_ACCOUNT, DEMO_PASSWORD)}
      >
        Тестовый вход
      </button>
      <button
        type="button"
        disabled={pending}
        className="btn-ghost"
        onClick={() => void signIn(DEMO_ENDPOINT, ADMIN_ACCOUNT, ADMIN_PASSWORD)}
      >
        Вход администратора
      </button>
      <p className="text-xs text-muted">Пользователь demo / demo. Администратор admin / admin.</p>
    </form>
  );
}
