"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError, api } from "@/lib/client-api";
import {
  ADMIN_ACCOUNT,
  ADMIN_PASSWORD,
  DEMO_ACCOUNT,
  DEMO_DOMAIN,
  DEMO_ENDPOINT,
  DEMO_PASSWORD,
} from "@/lib/demo-user";

type LoginMethod = "account" | "domain";

export function LoginForm() {
  const router = useRouter();
  const [method, setMethod] = useState<LoginMethod>("account");
  const [endpoint, setEndpoint] = useState("http://192.168.0.10:8080");
  const [domain, setDomain] = useState(DEMO_DOMAIN);
  const [accountName, setAccountName] = useState("admin");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const savedEndpoint = localStorage.getItem("zstack.endpoint");
      const savedAccount = localStorage.getItem("zstack.account");
      const savedMethod = localStorage.getItem("zstack.loginMethod");
      const savedDomain = localStorage.getItem("zstack.domain");
      if (savedEndpoint) setEndpoint(savedEndpoint);
      if (savedAccount) setAccountName(savedAccount);
      if (savedMethod === "domain" || savedMethod === "account") setMethod(savedMethod);
      if (savedDomain) setDomain(savedDomain);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function signIn(input: {
    endpoint: string;
    accountName: string;
    password: string;
    method: LoginMethod;
    domain?: string;
  }) {
    setError("");
    setPending(true);
    try {
      const session = await api<{ role?: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          endpoint: input.endpoint,
          accountName: input.accountName,
          password: input.password,
          method: input.method,
          domain: input.method === "domain" ? input.domain : undefined,
        }),
      });
      localStorage.setItem("zstack.endpoint", input.endpoint);
      localStorage.setItem("zstack.account", input.accountName);
      localStorage.setItem("zstack.loginMethod", input.method);
      if (input.method === "domain" && input.domain) {
        localStorage.setItem("zstack.domain", input.domain);
      }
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
    await signIn({ endpoint, accountName, password, method, domain });
  }

  return (
    <form onSubmit={(event) => void onSubmit(event)} className="grid gap-3">
      <div role="radiogroup" aria-label="Способ входа" className="grid grid-cols-2 gap-1 rounded-xl border border-line p-1">
        <button
          type="button"
          role="radio"
          aria-checked={method === "account"}
          className={`rounded-xl px-2 py-1.5 text-center text-sm leading-tight ${
            method === "account" ? "bg-copper font-semibold text-white" : "text-muted"
          }`}
          onClick={() => setMethod("account")}
        >
          Учётная запись
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={method === "domain"}
          className={`rounded-xl px-2 py-1.5 text-center text-sm leading-tight ${
            method === "domain" ? "bg-copper font-semibold text-white" : "text-muted"
          }`}
          onClick={() => setMethod("domain")}
        >
          Домен
        </button>
      </div>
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
      {method === "domain" ? (
        <label className="grid gap-2 text-sm">
          <span className="text-muted">Домен</span>
          <input
            required
            name="domain"
            autoComplete="off"
            value={domain}
            onChange={(event) => setDomain(event.target.value)}
            className="field"
            placeholder="corp.local"
          />
        </label>
      ) : null}
      <label className="grid gap-2 text-sm">
        <span className="text-muted">{method === "domain" ? "Пользователь домена" : "Учётная запись"}</span>
        <input
          required
          name="account"
          autoComplete="username"
          value={accountName}
          onChange={(event) => setAccountName(event.target.value)}
          className="field"
          placeholder={method === "domain" ? "ivanov" : undefined}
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
      {method === "account" ? (
        <>
          <button
            type="button"
            disabled={pending}
            className="btn-ghost"
            onClick={() =>
              void signIn({
                endpoint: DEMO_ENDPOINT,
                accountName: DEMO_ACCOUNT,
                password: DEMO_PASSWORD,
                method: "account",
              })
            }
          >
            Тестовый вход
          </button>
          <button
            type="button"
            disabled={pending}
            className="btn-ghost"
            onClick={() =>
              void signIn({
                endpoint: DEMO_ENDPOINT,
                accountName: ADMIN_ACCOUNT,
                password: ADMIN_PASSWORD,
                method: "account",
              })
            }
          >
            Вход администратора
          </button>
          <p className="text-xs text-muted">demo / demo · admin / admin</p>
        </>
      ) : (
        <>
          <button
            type="button"
            disabled={pending}
            className="btn-ghost"
            onClick={() =>
              void signIn({
                endpoint: DEMO_ENDPOINT,
                accountName: DEMO_ACCOUNT,
                password: DEMO_PASSWORD,
                method: "domain",
                domain: DEMO_DOMAIN,
              })
            }
          >
            Тестовый домен
          </button>
          <p className="text-xs text-muted">demo · demo.local · demo</p>
        </>
      )}
    </form>
  );
}
