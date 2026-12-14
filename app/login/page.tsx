import { LoginForm } from "@/components/login-form";

export default function LoginPage() {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_26rem]">
      <section className="hidden flex-col justify-between bg-paper px-10 py-10 text-[#f4f6f8] lg:flex">
        <p className="text-lg font-semibold tracking-tight">ZStack</p>
        <div className="max-w-md">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">Частное облако для своих услуг</h1>
          <p className="mt-4 text-base leading-relaxed text-[#c5d0dc]">
            Закажите сервер, базу, том или namespace в пределах квоты учётной записи и управляйте уже запущенным.
          </p>
        </div>
        <p className="text-sm text-[#c5d0dc]">Узел управления ZStack</p>
      </section>
      <section className="flex items-center px-4 py-10 lg:px-10">
        <div className="mx-auto w-full max-w-sm">
          <h1 className="page-title lg:hidden">Вход</h1>
          <h2 className="hidden text-2xl font-semibold tracking-tight text-paper lg:block">Вход</h2>
          <p className="mt-2 text-sm text-muted">Учётная запись узла или пользователь домена.</p>
          <div className="mt-6">
            <LoginForm />
          </div>
        </div>
      </section>
    </div>
  );
}
