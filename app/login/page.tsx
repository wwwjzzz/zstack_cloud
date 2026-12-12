import { LoginForm } from "@/components/login-form";

export default function LoginPage() {
  return (
    <div className="grid min-h-full lg:grid-cols-[1.1fr_0.9fr]">
      <section className="flex flex-col justify-between px-6 py-10 md:px-12">
        <p className="font-mono text-xs tracking-[0.22em] text-copper uppercase">ZStack Cloud</p>
        <div className="max-w-xl py-16">
          <h1 className="text-4xl leading-tight text-paper md:text-5xl">
            Портал заказа и развёртывания услуг
          </h1>
          <p className="mt-6 text-base leading-7 text-muted">
            Подключитесь к узлу управления частного облака и создавайте виртуальные серверы из
            образов, вычислительных планов и сетей, которые уже есть в ZStack.
          </p>
        </div>
        <p className="text-xs text-muted">Сессия API передаётся заголовком OAuth и живёт в httpOnly cookie.</p>
      </section>
      <section className="border-line bg-panel px-6 py-10 md:px-12 lg:border-l">
        <h2 className="text-2xl text-paper">Вход</h2>
        <div className="mt-8">
          <LoginForm />
        </div>
      </section>
    </div>
  );
}
