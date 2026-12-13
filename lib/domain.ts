const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
const LOGIN_NAME = /^[A-Za-z0-9._-]{1,64}$/;

export type DomainIdentity = {
  domain: string;
  accountName: string;
  uid: string;
};

export class DomainLoginError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "DomainLoginError";
    this.status = status;
  }
}

export function parseDomainLogin(domainInput: string, usernameInput: string): DomainIdentity {
  const domain = normalizeDomain(domainInput);
  const raw = usernameInput.trim();
  if (!raw) {
    throw new DomainLoginError("Укажите пользователя домена");
  }

  const upn = raw.match(/^([^@\\]+)@([^@\\]+)$/);
  if (upn) {
    const accountName = upn[1];
    const embedded = normalizeDomain(upn[2]);
    assertLoginName(accountName);
    if (embedded !== domain) {
      throw new DomainLoginError("Домен в имени не совпадает с указанным доменом");
    }
    return { domain, accountName, uid: `${accountName}@${domain}` };
  }

  const downLevel = raw.match(/^([^@\\]+)\\([^@\\]+)$/);
  if (downLevel) {
    const netbios = downLevel[1];
    const accountName = downLevel[2];
    assertLoginName(accountName);
    if (!netbiosMatches(netbios, domain)) {
      throw new DomainLoginError("Домен в имени не совпадает с указанным доменом");
    }
    return { domain, accountName, uid: accountName };
  }

  assertLoginName(raw);
  return { domain, accountName: raw, uid: raw };
}

export function assertDomainAllowed(domain: string) {
  const raw = process.env.AUTH_DOMAINS?.trim();
  if (!raw) return;
  const allowed = raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  if (!allowed.includes(domain)) {
    throw new DomainLoginError("Этот домен не разрешён для входа", 403);
  }
}

function normalizeDomain(input: string): string {
  const domain = input.trim().toLowerCase().replace(/\.$/, "");
  if (!domain || domain.length > 253 || domain.includes("..")) {
    throw new DomainLoginError("Укажите домен, например corp.local");
  }
  const labels = domain.split(".");
  if (!labels.every((label) => DOMAIN_LABEL.test(label))) {
    throw new DomainLoginError("Укажите домен, например corp.local");
  }
  return domain;
}

function assertLoginName(name: string) {
  if (!LOGIN_NAME.test(name)) {
    throw new DomainLoginError("Имя пользователя домена указано неверно");
  }
}

function netbiosMatches(netbios: string, domain: string): boolean {
  const left = netbios.trim().toLowerCase();
  if (!DOMAIN_LABEL.test(left)) return false;
  return left === domain || domain.split(".")[0] === left;
}
